// Presentation only: Operations, roster classification and exports keep their original values.
export function annualFlightLabel(value: string): string {
  switch (value) {
    case '請辦公室協助訂票':
    case '辦公室代訂':
      return '教會協助'
    case '從海外飛行（請洽辦公室）':
      return '海外'
    case '特殊狀況者（請洽辦公室）':
      return '特殊狀況'
    default:
      return value
  }
}
