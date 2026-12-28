import { Result, Button } from 'antd';

import useLanguage from '@/locale/useLanguage';

const About = () => {
  const translate = useLanguage();
  return (
    <Result
      status="info"
      title="Disha Machinary"
      subTitle="Disha Machinary ERP / Billing — Made with ❤️ by RiseWithMedia"
      extra={
        <div>
          <p style={{ color: '#64748b', marginBottom: 12 }}>
            For queries / help contact:{' '}
            <a href="https://risewithmedia.com/contact" target="_blank" rel="noopener noreferrer">
              risewithmedia.com/contact
            </a>
            {' · '}
            <a href="tel:9342544648" style={{ fontWeight: 600 }}>
              📞 9342544648
            </a>
          </p>
          <Button
            type="primary"
            href="https://risewithmedia.com/contact"
            target="_blank"
            rel="noopener noreferrer"
          >
            Contact Support (risewithmedia.com/contact)
          </Button>
        </div>
      }
    />
  );
};

export default About;
