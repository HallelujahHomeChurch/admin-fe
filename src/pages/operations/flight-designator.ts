import {carriers} from './flight-options'

// Presentation only: retain the entered flight and never use this for record identity.
export function flightDesignator(value: string): string | undefined {
  const normalized = value.normalize('NFKC').toUpperCase().trim();
  // Match Operations' AirlineName boundary and exclude every other decimal number.
  const match = normalized.match(/^(?:[^\p{Nd}]*[^A-Z0-9\p{Nd}])?([A-Z][A-Z0-9]|[0-9][A-Z])[ \t\r\n\f]*([0-9]{1,4}[A-Z]?)(?:[^A-Z0-9\p{Nd}][^\p{Nd}]*)?$/u);
  return match ? match[1] + match[2] : undefined;
}

const airlineAliases:Record<string,string[]>={
  CI:['CHINA AIRLINES'],BR:['EVA AIR'],JX:['STARLUX','STARLUX AIRLINES'],
  MH:['MALAYSIA AIRLINES'],AK:['AIRASIA','馬來西亞亞洲航空公司'],OD:['BATIK AIR'],
}

// Never remove a note or a conflicting airline name.
export function flightLabel(value:string){
  const number=flightDesignator(value)
  const carrier=carriers.find(c=>c.code===number?.slice(0,2))
  if(!number||!carrier)return value
  const normal=value.normalize('NFKC').toUpperCase().trim()
  const prefix=normal.replace(/[A-Z0-9]{2}\s*\d{1,4}[A-Z]?$/,'').trim()
  return !prefix||prefix===carrier.name||airlineAliases[carrier.code]?.includes(prefix)?number:value
}
