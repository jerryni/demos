// 所有业务页面共用中文 CSV 导出。为文本转义双引号，并避免表格应用把用户输入当作公式。
export function downloadCsv(name: string, rows: (string | number)[][]) {
  const escape = (value: string | number) => {
    const raw = String(value);
    return (
      '"' +
      (/^[=+@\-\t\r\n]/.test(raw) ? "'" : "") +
      raw.replace(/"/g, '""') +
      '"'
    );
  };
  const blob = new Blob(
    ["\uFEFF" + rows.map((r) => r.map(escape).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8;" },
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
