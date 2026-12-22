// Only combine both parts from a legacy, authorized document. A partial
// legacy value does not prove a mononym. Never derive parts from free text.
export function passportName(doc:{PassportName?:string;Family:string;Given:string}) {
  if (doc.PassportName !== undefined && doc.PassportName !== '') {
    return typeof doc.PassportName === 'string' ? doc.PassportName : ''
  }
  return typeof doc.Family==='string' && doc.Family.trim() && typeof doc.Given==='string' && doc.Given.trim()
    ? doc.Family.trim()+' '+doc.Given.trim() : ''
}

export const ticketFields=['護照英文姓名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email']
export const ticketColumns=['報名編號','姓名',...ticketFields,'訂票狀態']

export function ticketRow(row:string[]) {
  if (!Array.isArray(row)||!row.every(v=>typeof v==='string')) throw Error()
  if (row.length===ticketColumns.length) return row
  if (row.length!==ticketColumns.length+1) throw Error()
  const name=passportName({Family:row[2],Given:row[3]})
  if (!name && (row[2]||row[3])) throw Error()
  return [row[0],row[1],name,...row.slice(4)]
}

// Headerless details cannot prove their layout by length alone: a damaged
// legacy row can also have 12 fields. Require the authorized passenger name.
export function verifiedTicketRow(raw:string[],englishName:unknown) {
  const row=ticketRow(raw)
  // Legacy ticketResult trims the joined string, not each part separately.
  const parts=raw.length===13?[raw[2],raw[3]]:[raw[2]]
  if(parts.some(part=>typeof part!=='string'||!/\p{L}/u.test(part)||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(part)))throw Error()
  if(parts.length===2)row[2]=parts.join(' ').trim()
  if(englishName!==row[2])throw Error()
  return row
}

// The former 13-column layout is accepted during rollout. Never shift
// a document number or a booking status across an unknown layout.
export function ticketTable<T extends {headers:string[];rows:string[][]}>(result:T) {
  const {headers,rows}=result
  if (!Array.isArray(headers)||!Array.isArray(rows)) throw Error()
  const legacy=headers.length===13
  if (legacy && (headers[2]!=='護照英文姓'||headers[3]!=='護照英文名')) throw Error()
  const labels=legacy?[...headers.slice(0,2),'護照英文姓名',...headers.slice(4)]:headers
  if (labels.length!==ticketColumns.length||!ticketColumns.every((field,i)=>field===labels[i])) throw Error()
  return {...result,headers:labels,rows:rows.map(row=>{
    if (row.length!==headers.length) throw Error()
    return ticketRow(row)
  })}
}
