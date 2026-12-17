import { useEffect, useState } from 'react';

/** True on phone-width screens (below Tailwind's md = 768px). Desktop keeps its original layout. */
const QUERY = '(max-width: 767px)';
export const useMobile = () => {
  const [mobile, setMobile] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(QUERY), on = () => setMobile(mq.matches);
    mq.addEventListener('change', on); on();
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
};
