// 화면 말. 오르카의 언어를 따르며, 한국어가 아니면 영어로 보여 준다.
export type Lang = 'ko' | 'en'
let lang: Lang = 'en'

export const langOf = (locale: string): Lang => (/^ko\b/i.test(locale) ? 'ko' : 'en')
export const currentLang = () => lang
/** 말이 바뀌었으면 true */
export function setLang(locale: string): boolean {
  const next = langOf(locale)
  const isChanged = next !== lang
  lang = next
  return isChanged
}
/** 부를 때의 말로 고른다. 상수에 담아 두면 말이 바뀌어도 따라가지 않으므로 그릴 때마다 부른다. */
export const t = (ko: string, en: string): string => (lang === 'ko' ? ko : en)
