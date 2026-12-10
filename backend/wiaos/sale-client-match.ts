export const normalizedCustomerName=(value:string)=>value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
/** Match accented spellings with bounded candidate output, then require exact normalized equality. */
export function saleClientPattern(name:string){
 return [...name.trim()].map(char=>/[aeiouc]/.test(normalizedCustomerName(char))?'_':char.replace(/[\\%_]/g,value=>'\\'+value)).join('');
}
