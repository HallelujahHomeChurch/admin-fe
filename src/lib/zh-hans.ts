import OpenCC from 'opencc-js/t2cn'

export const tw2s = OpenCC.Converter({ from: 'tw', to: 'cn' })

export function convertZhHans<T extends Record<string, string>>(source: T, target: T, fields: readonly (keyof T)[], replace = false): T {
  const filled: Record<string, string> = { ...target }
  for (const field of fields) {
    const key = String(field)
    if (replace || !target[key].trim()) filled[key] = tw2s(source[key])
  }
  return filled as T
}

export function fillBlankZhHans<T extends Record<string, string>>(source: T, target: T, fields: readonly (keyof T)[]): T {
  return convertZhHans(source, target, fields)
}
