import { Component, Input } from "@angular/core";
const paths: Record<string, string> = {
  megaphone: "M3 9h5l12-5v16L8 15H3z M8 9v6 M5 15l2 6h4l-2-6 M22 10v4",
  ticket: "M4 5h16v5a2 2 0 0 0 0 4v5H4v-5a2 2 0 0 0 0-4V5Z M15 5v2m0 3v4m0 3v2",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  chart: "M4 3v17h17 M8 15v-4 M13 15V7 M18 15V4",
  plus: "M12 5v14 M5 12h14",
  search: "M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  down: "m6 9 6 6 6-6",
  right: "m9 5 7 7-7 7",
  arrow: "M5 12h14 m-5-5 5 5-5 5",
  download: "M12 3v12 m-5-5 5 5 5-5 M4 16v5h16v-5",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  edit: "m16 3 5 5-12 12H4v-5L16 3Z M13 6l5 5",
  trash: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7m4-7v7",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M6 18 18 6",
  help: "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2-3 4 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  logout: "M9 21H4V3h5 M9 12h12 m-5-5 5 5-5 5",
  user: "M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 5a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  lock: "M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4 M12 14v3",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  eyeOff:
    "m3 3 18 18 M10 5h2c7 0 10 7 10 7a18 18 0 0 1-3 4 M6 6a18 18 0 0 0-4 6s3 7 10 7c2 0 4-1 5-2",
  calendar: "M3 5h18v16H3z M7 3v4m10-4v4 M3 11h18",
  clock: "M12 7v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
  wallet: "M20 8V4H4v16h16v-4 M4 8h17v8h-7V8 M17 12h.01",
  trend: "m3 17 6-6 4 4 8-10 M15 5h6v6",
  gift: "M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z",
  percent:
    "m5 19 14-14 M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M21 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  truck:
    "M1 3h13v13H1z M14 8h5l4 5v3h-9 M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M21 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  menu: "M4 6h16M4 12h16M4 18h16",
  pause: "M8 4v16M16 4v16",
  play: "m6 3 14 9-14 9V3Z",
  copy: "M9 9h12v12H9z M5 15H3V3h12v2",
  spark: "m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3Z",
  leaf: "M20 3s-13-3-16 7 9 15 13 6c3-5 3-13 3-13Z M5 21l9-12",
  refresh: "M20 7a9 9 0 1 0 1 8 M20 2v6h-6",
};
@Component({
  selector: "app-icon",
  template:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path [attr.d]="path"></path></svg>',
  styles: [
    ":host{display:inline-flex;width:20px;height:20px;flex-shrink:0;vertical-align:middle}svg{width:100%;height:100%}",
  ],
})
export class IconComponent {
  @Input() name = "ticket";
  get path(): string {
    return paths[this.name] || paths["ticket"];
  }
}
