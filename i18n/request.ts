import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import ru from '@/messages/ru.json';
import kk from '@/messages/kk.json';

export default getRequestConfig(async () => {
  const locale = (await cookies()).get('NEXT_LOCALE')?.value === 'kk' ? 'kk' : 'ru';
  return { locale, messages: locale === 'kk' ? kk : ru, timeZone: 'Asia/Almaty' };
});
