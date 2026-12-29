// CSV 仅导出当前视图，防止名称以公式字符开头时被电子表格执行。
export function csvValue(value){
  let s=value==null?'':String(value);
  if(typeof value==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s;
  return '"'+s.replace(/"/g,'""')+'"';
}
export function downloadCSV(name, rows){
  const blob=new Blob(['\ufeff'+rows.map(r=>r.map(csvValue).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
