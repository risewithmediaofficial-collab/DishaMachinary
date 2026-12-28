const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');
const { Query, Aggregator } = require('mingo');

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

function generateObjectIdHex() {
  return crypto.randomBytes(12).toString('hex');
}

function reviveDates(obj) {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    return ISO_DATE_RE.test(obj) ? new Date(obj) : obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(reviveDates);
  }
  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = reviveDates(v);
    }
    return out;
  }
  return obj;
}

function normalizeIdsInFilter(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date || val instanceof RegExp) return val;
  if (typeof val === 'object' && val._bsontype === 'ObjectId') return String(val);
  if (Array.isArray(val)) return val.map(normalizeIdsInFilter);
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = normalizeIdsInFilter(v);
    }
    return out;
  }
  return val;
}

function cloneDoc(doc) {
  return reviveDates(JSON.parse(JSON.stringify(doc)));
}

function getByPath(obj, dotPath) {
  return dotPath.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function setByPath(obj, dotPath, value) {
  const parts = dotPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') {
      cur[parts[i]] = {};
    }
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function applyMongoUpdate(doc, updateObj, isInsert = false) {
  const target = cloneDoc(doc);
  if (!updateObj || typeof updateObj !== 'object') return target;

  const hasOperators = Object.keys(updateObj).some((k) => k.startsWith('$'));
  if (!hasOperators) {
    for (const [k, v] of Object.entries(updateObj)) {
      if (k !== '_id') target[k] = normalizeIdsInFilter(v);
    }
    return target;
  }

  if (updateObj.$set) {
    for (const [k, v] of Object.entries(updateObj.$set)) {
      setByPath(target, k, normalizeIdsInFilter(v));
    }
  }
  for (const [k, v] of Object.entries(updateObj)) {
    if (!k.startsWith('$') && k !== '_id') {
      setByPath(target, k, normalizeIdsInFilter(v));
    }
  }
  if (isInsert && updateObj.$setOnInsert) {
    for (const [k, v] of Object.entries(updateObj.$setOnInsert)) {
      if (getByPath(target, k) === undefined) {
        setByPath(target, k, normalizeIdsInFilter(v));
      }
    }
  }
  if (updateObj.$inc) {
    for (const [k, v] of Object.entries(updateObj.$inc)) {
      const cur = Number(getByPath(target, k) || 0);
      setByPath(target, k, cur + Number(v));
    }
  }
  if (updateObj.$max) {
    for (const [k, v] of Object.entries(updateObj.$max)) {
      const cur = getByPath(target, k);
      if (cur === undefined || Number(v) > Number(cur)) {
        setByPath(target, k, v);
      }
    }
  }
  if (updateObj.$push) {
    for (const [k, v] of Object.entries(updateObj.$push)) {
      const arr = Array.isArray(getByPath(target, k)) ? [...getByPath(target, k)] : [];
      arr.push(normalizeIdsInFilter(v));
      setByPath(target, k, arr);
    }
  }
  if (updateObj.$addToSet) {
    for (const [k, v] of Object.entries(updateObj.$addToSet)) {
      const arr = Array.isArray(getByPath(target, k)) ? [...getByPath(target, k)] : [];
      const itemsToAdd = v && typeof v === 'object' && Array.isArray(v.$each) ? v.$each : [v];
      for (const rawItem of itemsToAdd) {
        const normV = normalizeIdsInFilter(rawItem);
        if (!arr.some((item) => String(item) === String(normV))) {
          arr.push(normV);
        }
      }
      setByPath(target, k, arr);
    }
  }
  if (updateObj.$pull) {
    for (const [k, v] of Object.entries(updateObj.$pull)) {
      const arr = Array.isArray(getByPath(target, k)) ? getByPath(target, k) : [];
      const normV = normalizeIdsInFilter(v);
      setByPath(
        target,
        k,
        arr.filter((item) => String(item) !== String(normV))
      );
    }
  }
  if (updateObj.$unset) {
    for (const k of Object.keys(updateObj.$unset)) {
      delete target[k];
    }
  }
  return target;
}

class SqliteStore {
  constructor() {
    this.db = null;
    this.dbPath = null;
    this.collections = new Map();
    this.models = new Map();
    this.schemas = new Map();
  }

  async init(dbFilePath) {
    const SQL = await initSqlJs();
    this.dbPath = path.resolve(dbFilePath);
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.db.run(`
      CREATE TABLE IF NOT EXISTS collections_data (
        collection TEXT NOT NULL,
        _id TEXT NOT NULL,
        doc TEXT NOT NULL,
        PRIMARY KEY (collection, _id)
      );
      CREATE INDEX IF NOT EXISTS idx_collection ON collections_data(collection);
    `);

    const stmt = this.db.prepare('SELECT collection, _id, doc FROM collections_data');
    while (stmt.step()) {
      const row = stmt.getAsObject();
      if (!this.collections.has(row.collection)) {
        this.collections.set(row.collection, new Map());
      }
      try {
        const parsed = reviveDates(JSON.parse(row.doc));
        this.collections.get(row.collection).set(row._id, parsed);
      } catch (e) {}
    }
    stmt.free();

    if (!fs.existsSync(this.dbPath)) {
      this.flushToDisk();
    }
    console.log(`✅ SQLite local database ready → ${this.dbPath}`);
  }

  flushToDisk() {
    if (!this.db || !this.dbPath) return;
    const data = this.db.export();
    const buffer = Buffer.from(data);
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, this.dbPath);
  }

  getCollectionMap(name) {
    if (!this.collections.has(name)) {
      this.collections.set(name, new Map());
    }
    return this.collections.get(name);
  }

  saveDoc(collection, doc) {
    const map = this.getCollectionMap(collection);
    const id = String(doc._id);
    const stored = cloneDoc(doc);
    map.set(id, stored);
    this.db.run(
      'INSERT OR REPLACE INTO collections_data (collection, _id, doc) VALUES (?, ?, ?)',
      [collection, id, JSON.stringify(stored)]
    );
    this.flushToDisk();
    return cloneDoc(stored);
  }

  removeDoc(collection, id) {
    const map = this.getCollectionMap(collection);
    map.delete(String(id));
    this.db.run('DELETE FROM collections_data WHERE collection = ? AND _id = ?', [
      collection,
      String(id),
    ]);
    this.flushToDisk();
  }

  getAllDocs(collection) {
    const map = this.getCollectionMap(collection);
    return Array.from(map.values()).map((d) => cloneDoc(d));
  }
}

const store = new SqliteStore();

function applyDefaults(schema, rawData) {
  const doc = normalizeIdsInFilter({ ...rawData });
  if (!doc._id) {
    doc._id = generateObjectIdHex();
  } else {
    doc._id = String(doc._id);
  }

  const paths = schema?.paths || {};
  for (const [key, pathObj] of Object.entries(paths)) {
    if (key === '_id' || key === '__v') continue;
    if (doc[key] === undefined && pathObj?.defaultValue !== undefined) {
      doc[key] =
        typeof pathObj.defaultValue === 'function'
          ? pathObj.defaultValue()
          : cloneDoc(pathObj.defaultValue);
    }
  }
  return doc;
}

function populateDoc(doc, schema, populatePaths = []) {
  if (!doc || typeof doc !== 'object') return doc;
  const result = { ...doc };
  const schemaPaths = schema?.paths || {};

  const targets = new Set(populatePaths);
  for (const [key, pathObj] of Object.entries(schemaPaths)) {
    if (pathObj?.options?.autopopulate && pathObj?.options?.ref) {
      targets.add(key);
    }
  }

  for (const field of targets) {
    const pathObj = schemaPaths[field];
    const refModelName = pathObj?.options?.ref;
    if (!refModelName || !store.models.has(refModelName)) continue;

    const val = result[field];
    if (!val) continue;
    const targetCol = refModelName.toLowerCase();
    const targetMap = store.getCollectionMap(targetCol);

    if (Array.isArray(val)) {
      result[field] = val.map((id) => {
        const refId = typeof id === 'object' && id._id ? String(id._id) : String(id);
        return targetMap.has(refId) ? cloneDoc(targetMap.get(refId)) : id;
      });
    } else {
      const refId = typeof val === 'object' && val._id ? String(val._id) : String(val);
      if (targetMap.has(refId)) {
        result[field] = cloneDoc(targetMap.get(refId));
      }
    }
  }
  return result;
}

function createSqliteModel(modelName, schema) {
  const collectionName = modelName.toLowerCase();
  store.schemas.set(modelName, schema);

  class SqliteDocument {
    constructor(data = {}) {
      const initialized = applyDefaults(schema, data);
      Object.assign(this, initialized);
    }

    toObject() {
      const plain = {};
      for (const [k, v] of Object.entries(this)) {
        if (typeof v !== 'function') plain[k] = v;
      }
      return plain;
    }

    async save() {
      if (!this._id) this._id = generateObjectIdHex();
      this.updatedAt = new Date();
      if (!this.createdAt) this.createdAt = new Date();
      const saved = store.saveDoc(collectionName, this.toObject());
      const populated = populateDoc(saved, schema, []);
      return new SqliteDocument(populated);
    }
  }

  // Attach schema instance methods (e.g., generateHash, validPassword)
  if (schema?.methods) {
    for (const [methodName, fn] of Object.entries(schema.methods)) {
      SqliteDocument.prototype[methodName] = fn;
    }
  }

  const wrapDoc = (raw, populateList = [], isLean = false) => {
    if (!raw) return null;
    const pop = populateDoc(raw, schema, populateList);
    return isLean ? pop : new SqliteDocument(pop);
  };

  const makeQuery = (execFn) => {
    const state = {
      sortObj: null,
      skipNum: 0,
      limitNum: 0,
      selectStr: null,
      populateList: [],
      isLean: false,
    };

    const q = {
      sort(s) { state.sortObj = s; return q; },
      skip(n) { state.skipNum = Number(n || 0); return q; },
      limit(n) { state.limitNum = Number(n || 0); return q; },
      select(s) { state.selectStr = s; return q; },
      populate(p) {
        if (typeof p === 'string') state.populateList.push(p);
        else if (p?.path) state.populateList.push(p.path);
        return q;
      },
      lean(flag = true) { state.isLean = Boolean(flag); return q; },
      session() { return q; },
      exec() { return execFn(state); },
      then(resolve, reject) { return execFn(state).then(resolve, reject); },
      catch(reject) { return execFn(state).catch(reject); },
    };
    return q;
  };

  const Model = function (data) {
    return new SqliteDocument(data);
  };

  Model.modelName = modelName;
  Model.schema = schema;

  Model.find = (filter = {}) =>
    makeQuery(async (state) => {
      const docs = store.getAllDocs(collectionName);
      const cleanFilter = normalizeIdsInFilter(filter);
      const query = new Query(cleanFilter);
      let matched = query.find(docs).all();

      if (state.sortObj && typeof state.sortObj === 'object') {
        const entries = Object.entries(state.sortObj);
        matched.sort((a, b) => {
          for (const [field, dir] of entries) {
            const va = getByPath(a, field);
            const vb = getByPath(b, field);
            if (va === vb) continue;
            if (va === undefined || va === null) return 1;
            if (vb === undefined || vb === null) return -1;
            const cmp = va > vb ? 1 : -1;
            return dir === -1 || dir === 'desc' ? -cmp : cmp;
          }
          return 0;
        });
      }

      if (state.skipNum > 0) matched = matched.slice(state.skipNum);
      if (state.limitNum > 0) matched = matched.slice(0, state.limitNum);

      return matched.map((d) => wrapDoc(d, state.populateList, state.isLean));
    });

  Model.findOne = (filter = {}) =>
    makeQuery(async (state) => {
      const q = Model.find(filter).sort(state.sortObj).limit(1).lean(state.isLean);
      for (const p of state.populateList) q.populate(p);
      const list = await q.exec();
      return list[0] || null;
    });

  Model.findById = (id) => Model.findOne({ _id: String(id) });

  Model.create = async (input) => {
    if (Array.isArray(input)) {
      const out = [];
      for (const item of input) {
        const doc = new SqliteDocument(item);
        out.push(await doc.save());
      }
      return out;
    }
    const doc = new SqliteDocument(input);
    return await doc.save();
  };

  Model.insertMany = async (arr) => Model.create(arr);

  Model.countDocuments = async (filter = {}) => {
    const docs = store.getAllDocs(collectionName);
    const cleanFilter = normalizeIdsInFilter(filter);
    return new Query(cleanFilter).find(docs).all().length;
  };

  Model.findOneAndUpdate = (filter = {}, updateObj = {}, options = {}) =>
    makeQuery(async (state) => {
      const docs = store.getAllDocs(collectionName);
      const cleanFilter = normalizeIdsInFilter(filter);
      const existing = new Query(cleanFilter).find(docs).all()[0] || null;

      if (!existing && !options.upsert) {
        return null;
      }

      const base = existing || applyDefaults(schema, cleanFilter);
      const updated = applyMongoUpdate(base, updateObj, !existing);
      updated.updatedAt = new Date();
      const saved = store.saveDoc(collectionName, updated);
      const finalDoc = options.new ? saved : existing;
      return finalDoc ? wrapDoc(finalDoc, state.populateList, state.isLean) : null;
    });

  Model.findByIdAndUpdate = (id, updateObj, options = {}) =>
    Model.findOneAndUpdate({ _id: String(id) }, updateObj, options);

  Model.updateOne = async (filter = {}, updateObj = {}, options = {}) => {
    const res = await Model.findOneAndUpdate(filter, updateObj, { ...options, new: true }).exec();
    return { matchedCount: res ? 1 : 0, modifiedCount: res ? 1 : 0 };
  };

  Model.updateMany = async (filter = {}, updateObj = {}) => {
    const docs = store.getAllDocs(collectionName);
    const matched = new Query(normalizeIdsInFilter(filter)).find(docs).all();
    for (const doc of matched) {
      const updated = applyMongoUpdate(doc, updateObj, false);
      updated.updatedAt = new Date();
      store.saveDoc(collectionName, updated);
    }
    return { matchedCount: matched.length, modifiedCount: matched.length };
  };

  Model.deleteOne = async (filter = {}) => {
    const docs = store.getAllDocs(collectionName);
    const target = new Query(normalizeIdsInFilter(filter)).find(docs).all()[0];
    if (target) {
      store.removeDoc(collectionName, target._id);
      return { deletedCount: 1 };
    }
    return { deletedCount: 0 };
  };

  Model.deleteMany = async (filter = {}) => {
    const docs = store.getAllDocs(collectionName);
    const matched = new Query(normalizeIdsInFilter(filter)).find(docs).all();
    for (const doc of matched) {
      store.removeDoc(collectionName, doc._id);
    }
    return { deletedCount: matched.length };
  };

  Model.aggregate = async (pipeline = []) => {
    const docs = store.getAllDocs(collectionName);
    const cleanPipeline = normalizeIdsInFilter(pipeline);
    const aggregator = new Aggregator(cleanPipeline);
    return aggregator.run(docs);
  };

  Model.bulkWrite = async (ops = []) => {
    let insertedCount = 0;
    let modifiedCount = 0;
    for (const op of ops) {
      if (op.insertOne?.document) {
        await Model.create(op.insertOne.document);
        insertedCount += 1;
      } else if (op.updateOne) {
        await Model.updateOne(op.updateOne.filter, op.updateOne.update, {
          upsert: Boolean(op.updateOne.upsert),
        });
        modifiedCount += 1;
      } else if (op.deleteOne) {
        await Model.deleteOne(op.deleteOne.filter);
      }
    }
    return { insertedCount, modifiedCount };
  };

  store.models.set(modelName, Model);
  return Model;
}

/**
 * Patches Mongoose in-process so all existing models and controllers
 * transparently run on local SQLite without any MongoDB server.
 */
function activateSqliteMongooseShim(mongoose) {
  const origModel = mongoose.model.bind(mongoose);
  mongoose.model = function (name, schema) {
    if (schema) {
      return createSqliteModel(name, schema);
    }
    if (store.models.has(name)) {
      return store.models.get(name);
    }
    return origModel(name);
  };

  mongoose.models = new Proxy(
    {},
    {
      get(_, prop) {
        return store.models.get(prop);
      },
      has(_, prop) {
        return store.models.has(prop);
      },
      ownKeys() {
        return Array.from(store.models.keys());
      },
      getOwnPropertyDescriptor(_, prop) {
        if (store.models.has(prop)) {
          return { enumerable: true, configurable: true, value: store.models.get(prop) };
        }
        return undefined;
      },
    }
  );

  // Override readyState so /api/health reports dbReady: true
  Object.defineProperty(mongoose.connection, 'readyState', {
    get: () => (store.db ? 1 : 0),
    configurable: true,
  });

  mongoose.connection.model = mongoose.model;
}

module.exports = {
  store,
  activateSqliteMongooseShim,
};
