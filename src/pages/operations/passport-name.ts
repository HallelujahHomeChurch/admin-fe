export type PassportDocumentName={PassportName?:string;Family:string;Given:string;NameBlank?:string;UnsplitName?:string}

export function passportDocumentParts(doc:PassportDocumentName) {
  return {surname:doc.Family,givenNames:doc.Given,blank:doc.NameBlank}
}

// A partial legacy value does not prove that a name field is blank.
export function passportName(doc:PassportDocumentName) {
  if (doc.UnsplitName) {
    return !doc.Family && !doc.Given && !doc.NameBlank && readablePart(doc.UnsplitName,257) ? doc.UnsplitName : ''
  }
  if (doc.NameBlank) {
    const parts=passportNameParts(passportDocumentParts(doc))
    return parts ? parts.surname || parts.givenNames : ''
  }
  if (doc.PassportName !== undefined && doc.PassportName !== '') {
    return typeof doc.PassportName === 'string' ? doc.PassportName : ''
  }
  return typeof doc.Family==='string' && doc.Family.trim() && typeof doc.Given==='string' && doc.Given.trim()
    ? doc.Family.trim()+' '+doc.Given.trim() : ''
}

export const ticketFields=['護照英文姓名','生日','性別','國籍','護照號碼','核發國','護照效期','聯絡手機','Email']
export const ticketColumns=['報名編號','姓名',...ticketFields,'訂票狀態']
export type PassportNameParts = {surname?: string; givenNames?: string; blank?: string}

export function ticketRow(row:string[]) {
  if (!Array.isArray(row)||!row.every(v=>typeof v==='string')) throw Error()
  if (row.length===ticketColumns.length) return row
  if (row.length!==ticketColumns.length+1) throw Error()
  const name=passportName({Family:row[2],Given:row[3]})
  if (!name && (row[2]||row[3])) throw Error()
  return [row[0],row[1],name,...row.slice(4)]
}

// Match Account's code-point limits and the annual workbook's XML/Excel
// constraints. Preserve joiners and internal spacing; never repair the input.
function readablePart(value:string,limit:number) {
  return typeof value==='string'&&value.trim()===value&&Array.from(value).length<=limit&&
    /\p{L}/u.test(value)&&!/_x[0-9a-f]{4}_/i.test(value)&&
    !/[\p{Cc}\p{Cs}\ufffe\uffff]|(?![\u200c\u200d])\p{Cf}/u.test(value)
}

export function passportNameParts(parts?: PassportNameParts) {
  const {surname, givenNames, blank} = parts ?? {}
  if (blank) {
    if (blank==='family' && surname==='' && givenNames && readablePart(givenNames,257)) return {surname,givenNames,blank}
    if (blank==='given' && givenNames==='' && surname && readablePart(surname,128)) return {surname,givenNames,blank}
    return
  }
  if (surname && givenNames && readablePart(surname,128) && readablePart(givenNames,128))
    return {surname, givenNames}
}

// Check a typed pair independently of the legacy complete-name field.
// If there's no typed pair, retain the legacy check for headerless details.
export function verifiedTicketRow(raw:string[],englishName:unknown,expected?:PassportNameParts) {
  const row=ticketRow(raw)
  const legacy=raw.length===13?passportNameParts({surname:raw[2],givenNames:raw[3]}):undefined
  if(raw.length===13&&!legacy)throw Error()
  const parts=passportNameParts(expected)
  if(expected&&!parts)throw Error()
  if(parts){
    const name=[parts.surname,parts.givenNames].filter(Boolean).join(' ')
    if(legacy&&(legacy.surname!==parts.surname||legacy.givenNames!==parts.givenNames))throw Error()
    if(row[2]&&row[2]!==name)throw Error()
    return {row:[row[0],row[1],name,...row.slice(3)],parts}
  }
  if(!readablePart(row[2],257)||englishName!==row[2])throw Error()
  return {row,parts:legacy}
}

// The former 13-column layout is accepted during rollout. Never shift
// a document number or a booking status across an unknown layout.
export function ticketTable<T extends {headers:string[];rows:string[][];passportNames?:Record<string,PassportNameParts>}>(result:T) {
  const {headers,rows}=result
  if (!Array.isArray(headers)||!Array.isArray(rows)) throw Error()
  const legacy=headers.length===13
  if (legacy && (headers[2]!=='護照英文姓'||headers[3]!=='護照英文名')) throw Error()
  const labels=legacy?[...headers.slice(0,2),'護照英文姓名',...headers.slice(4)]:headers
  if (labels.length!==ticketColumns.length||!ticketColumns.every((field,i)=>field===labels[i])) throw Error()
  const passportNames:Record<string,PassportNameParts> = Object.create(null)
  const normalized=rows.map(row=>{
    if (row.length!==headers.length) throw Error()
    const line=ticketRow(row)
    const parts=passportNameParts(legacy?{surname:row[2],givenNames:row[3]}:result.passportNames?.[line[0]])
    if(parts)passportNames[line[0]]=parts
    return line
  })
  return {...result,headers:labels,rows:normalized,passportNames}
}
