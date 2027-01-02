import {expect, it} from 'vitest';
import {flightDesignator,flightLabel} from './flight-designator';

it.each([
  ['STARLUX Airlines JX725', 'JX725'], ['星宇航空ＪＸ ７２５', 'JX725'],
  ['AirAsia AK122', 'AK122'], ['Batik Air OD699', 'OD699'], ['br 015', 'BR015'],
  ['JX725 / AK122', undefined], ['JX725/726', undefined], ['JX725、726', undefined], ['JX725 或 726', undefined], ['JX725 or 726', undefined], ['726 或 JX725', undefined], ['726/JX725', undefined], ['JX725-726', undefined], ['JX725 または 726', undefined], ['JX725 또는 726', undefined], ['١٢ JX725', undefined], ['星宇航空 JX725（手填）', 'JX725'], ['AK122 and ZZ999', undefined],
  ['NOTJX725', undefined], ['OD', undefined], ['CI721234', undefined],
])('recognizes only one unambiguous designator in %s', (value, expected) => {
  expect(flightDesignator(value)).toBe(expected);
});

it('shortens only matching prefixes for the table and sidebar',()=>{
  expect(flightLabel('星宇航空JX725')).toBe('JX725')
  expect(flightLabel('馬來西亞亞洲航空公司AK122')).toBe('AK122')
  expect(flightLabel('星宇航空AK122')).toBe('星宇航空AK122')
  expect(flightLabel('JX725（手填）')).toBe('JX725（手填）')
})
