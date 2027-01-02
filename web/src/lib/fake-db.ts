/**
 * A tiny stand-in for the database, for tests only: tables of rows behind the few supabase-js calls
 * the server code makes. It keeps what's written, so a test can save, load again and compare.
 */
type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code?: string; message: string } | null };

export class FakeDb {
  private n = 0;
  constructor(
    public tables: Record<string, Row[]>,
    private unique: (table: string, rows: Row[], row: Row) => boolean = () => false,
  ) {}
  from = (table: string) => new Query(this, table);
  rows(table: string): Row[] {
    return (this.tables[table] ??= []);
  }
  add(table: string, row: Row): Result {
    const now = new Date().toISOString();
    const full = { id: `00000000-0000-4000-8000-${String(++this.n).padStart(12, "0")}`, created_at: now, updated_at: now, ...row };
    if (this.unique(table, this.rows(table), full)) return { data: null, error: { code: "23505", message: "duplicate" } };
    this.rows(table).push(full);
    return { data: [full], error: null };
  }
}

class Query implements PromiseLike<Result> {
  private tests: ((r: Row) => boolean)[] = [];
  private job: () => Result = () => ({ data: this.hits(), error: null });
  private one: "no" | "maybe" | "must" = "no";
  private newest: string | null = null;
  constructor(
    private db: FakeDb,
    private table: string,
  ) {}
  private hits(): Row[] {
    const rows = this.db.rows(this.table).filter((r) => this.tests.every((t) => t(r)));
    // Later rows are newer, which is all "order" is used for here.
    const sorted = this.newest ? [...rows].reverse() : rows;
    return sorted.map((r) => ({
      ...r,
      ...(this.table === "files"
        ? { media_readings: this.db.rows("media_readings").find((m) => m.file_id === r.id) ?? null }
        : {}),
    }));
  }
  select = () => this;
  limit = () => this;
  not = () => this;
  order(column: string, how?: { ascending?: boolean }) {
    this.newest = how?.ascending === false ? column : null;
    return this;
  }
  private where(t: (r: Row) => boolean) {
    this.tests.push(t);
    return this;
  }
  eq = (k: string, v: unknown) => this.where((r) => r[k] === v);
  is = (k: string, v: unknown) => this.where((r) => (r[k] ?? null) === v);
  in = (k: string, v: unknown[]) => this.where((r) => v.includes(r[k]));
  gte = () => this;
  /** Only the one filter the code uses: a waiting answer, or a check that was left unfinished. */
  or = (text: string) => {
    const before = /updated_at\.lt\."([^"]+)"/.exec(text)?.[1] ?? "";
    return this.where((r) => r.status === "answered" || (r.status === "checking" && String(r.updated_at) < before));
  };
  insert(row: Row) {
    this.job = () => this.db.add(this.table, row);
    return this;
  }
  upsert(row: Row, { onConflict }: { onConflict: string }) {
    const keys = onConflict.split(",");
    this.job = () => {
      const old = this.db.rows(this.table).find((r) => keys.every((k) => r[k] === row[k]));
      return old ? { data: [Object.assign(old, row)], error: null } : this.db.add(this.table, row);
    };
    return this;
  }
  update(fields: Row) {
    this.job = () => {
      const ids = new Set(this.hits().map((r) => r.id));
      const rows = this.db.rows(this.table).filter((r) => ids.has(r.id));
      for (const r of rows) Object.assign(r, fields);
      return { data: rows.map((r) => ({ ...r })), error: null };
    };
    return this;
  }
  delete() {
    this.job = () => {
      const ids = new Set(this.hits().map((r) => r.id));
      this.db.tables[this.table] = this.db.rows(this.table).filter((r) => !ids.has(r.id));
      return { data: null, error: null };
    };
    return this;
  }
  maybeSingle() {
    this.one = "maybe";
    return this;
  }
  single() {
    this.one = "must";
    return this;
  }
  then<A, B>(ok?: ((v: Result) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    let result = this.job();
    if (this.one !== "no" && !result.error) {
      const first = (result.data as Row[])[0] ?? null;
      result = first || this.one === "maybe" ? { data: first, error: null } : { data: null, error: { message: "no rows" } };
    }
    return Promise.resolve(result).then(ok, no);
  }
}
