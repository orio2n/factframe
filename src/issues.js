/**
 * An issue is { level, code, message, slide?, block?, type?, path?, hint? }.
 * level: "error" blocks the export, "warning" should be fixed, "info" is advice.
 */
export class Issues {
  constructor() {
    this.list = [];
  }

  add(level, code, message, where = {}) {
    const issue = { level, code, message };
    for (const key of ['slide', 'block', 'type', 'path', 'hint']) {
      if (where[key] != null) issue[key] = where[key];
    }
    this.list.push(issue);
    return issue;
  }

  error(code, message, where) { return this.add('error', code, message, where); }
  warn(code, message, where) { return this.add('warning', code, message, where); }
  info(code, message, where) { return this.add('info', code, message, where); }

  push(...issues) { this.list.push(...issues); }

  get errors() { return this.list.filter((i) => i.level === 'error'); }
  get warnings() { return this.list.filter((i) => i.level === 'warning'); }
}
