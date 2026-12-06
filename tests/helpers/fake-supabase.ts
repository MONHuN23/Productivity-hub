/**
 * Shared test helper: an in-memory stand-in for the user-JWT Supabase client used by the
 * `/api/documents/*` handlers. It supports exactly the query-builder calls those handlers
 * make (`select/eq/is/in/order/range/maybeSingle/single/insert/update`), simulates RLS by
 * only ever exposing rows whose `user_id` is the signed-in user, enforces the
 * `project_documents (user_id, project_id, filename)` unique key, and records every call.
 */
import { randomUUID } from "node:crypto";

import type { DocumentsSupabase } from "@/lib/documents/data";

export type Row = Record<string, unknown>;
export type TableName = "projects" | "project_documents" | "tasks" | "user_settings";

export interface RecordedCall {
  table: TableName;
  op: "select" | "insert" | "update";
  filters: [string, string, unknown][];
  values?: unknown;
}

export interface FakeSupabaseOptions {
  /** Signed-in user id, or `null` for a logged-out request. */
  userId: string | null;
  /** Make `auth.getUser()` throw (network failure). */
  authThrows?: boolean;
  tables?: Partial<Record<TableName, Row[]>>;
  /** Return a DB error for the n-th (0-based) matching operation on a table. */
  failures?: { table: TableName; op: RecordedCall["op"]; nth?: number; code?: string }[];
}

export interface FakeSupabase {
  client: DocumentsSupabase;
  tables: Record<TableName, Row[]>;
  calls: RecordedCall[];
  writes: () => RecordedCall[];
}

type Filter = { column: string; op: "eq" | "is" | "in"; value: unknown };

export function createFakeSupabase(options: FakeSupabaseOptions): FakeSupabase {
  const tables: Record<TableName, Row[]> = {
    projects: [...(options.tables?.projects ?? [])],
    project_documents: [...(options.tables?.project_documents ?? [])],
    tasks: [...(options.tables?.tasks ?? [])],
    user_settings: [...(options.tables?.user_settings ?? [])],
  };
  const calls: RecordedCall[] = [];
  const opCounts = new Map<string, number>();
  let clock = Date.parse("2026-12-01T09:00:00.000Z");

  function failureFor(table: TableName, op: RecordedCall["op"]) {
    const key = `${table}:${op}`;
    const index = opCounts.get(key) ?? 0;
    opCounts.set(key, index + 1);
    const failure = options.failures?.find((f) => f.table === table && f.op === op && (f.nth ?? 0) === index);
    return failure ? { message: "simulated failure", code: failure.code ?? "XX000" } : null;
  }

  class Query implements PromiseLike<{ data: unknown; error: unknown }> {
    private op: RecordedCall["op"] = "select";
    private filters: Filter[] = [];
    private orders: { column: string; ascending: boolean }[] = [];
    private rangeBounds: [number, number] | null = null;
    private mode: "many" | "maybe" | "single" = "many";
    private values: unknown;

    constructor(private readonly table: TableName) {}

    select() {
      return this;
    }
    insert(values: Row | Row[]) {
      this.op = "insert";
      this.values = Array.isArray(values) ? values : [values];
      return this;
    }
    update(values: Row) {
      this.op = "update";
      this.values = values;
      return this;
    }
    eq(column: string, value: unknown) {
      this.filters.push({ column, op: "eq", value });
      return this;
    }
    is(column: string, value: unknown) {
      this.filters.push({ column, op: "is", value });
      return this;
    }
    in(column: string, values: unknown[]) {
      this.filters.push({ column, op: "in", value: values });
      return this;
    }
    order(column: string, opts?: { ascending?: boolean }) {
      this.orders.push({ column, ascending: opts?.ascending ?? true });
      return this;
    }
    range(from: number, to: number) {
      this.rangeBounds = [from, to];
      return this;
    }
    maybeSingle() {
      this.mode = "maybe";
      return this;
    }
    single() {
      this.mode = "single";
      return this;
    }

    then<A = { data: unknown; error: unknown }, B = never>(
      onFulfilled?: ((value: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null,
      onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
    ): PromiseLike<A | B> {
      return Promise.resolve().then(() => this.execute()).then(onFulfilled, onRejected);
    }

    private visibleRows(): Row[] {
      // RLS: auth.uid() = user_id.
      return tables[this.table].filter((row) => options.userId !== null && row.user_id === options.userId);
    }

    private matches(row: Row): boolean {
      return this.filters.every((filter) =>
        filter.op === "in"
          ? (filter.value as unknown[]).includes(row[filter.column] ?? null)
          : (row[filter.column] ?? null) === filter.value,
      );
    }

    private shape(rows: Row[]): { data: unknown; error: unknown } {
      const copies = rows.map((row) => ({ ...row }));
      if (this.mode === "many") return { data: copies, error: null };
      if (copies.length > 1) return { data: null, error: { message: "multiple rows", code: "PGRST116" } };
      if (this.mode === "single" && copies.length === 0) return { data: null, error: { message: "no rows", code: "PGRST116" } };
      return { data: copies[0] ?? null, error: null };
    }

    private execute(): { data: unknown; error: unknown } {
      calls.push({
        table: this.table,
        op: this.op,
        filters: this.filters.map((filter) => [filter.op, filter.column, filter.value]),
        values: this.values,
      });
      const failure = failureFor(this.table, this.op);
      if (failure) return { data: null, error: failure };

      if (this.op === "select") {
        let rows = this.visibleRows().filter((row) => this.matches(row));
        for (const { column, ascending } of [...this.orders].reverse()) {
          rows = [...rows].sort((a, b) => {
            const left = String(a[column]);
            const right = String(b[column]);
            return (left < right ? -1 : left > right ? 1 : 0) * (ascending ? 1 : -1);
          });
        }
        if (this.rangeBounds) rows = rows.slice(this.rangeBounds[0], this.rangeBounds[1] + 1);
        return this.shape(rows);
      }

      if (options.userId === null) return { data: null, error: { message: "RLS", code: "42501" } };

      if (this.op === "insert") {
        const inserted: Row[] = [];
        for (const values of this.values as Row[]) {
          clock += 1000;
          const row: Row = {
            id: randomUUID(),
            user_id: options.userId,
            created_at: new Date(clock).toISOString(),
            ...values,
          };
          if (this.table === "project_documents") {
            const duplicate = tables.project_documents.some(
              (other) => other.user_id === row.user_id && other.project_id === row.project_id && other.filename === row.filename,
            );
            if (duplicate) return { data: null, error: { message: "duplicate key", code: "23505" } };
          }
          inserted.push(row);
        }
        tables[this.table].push(...inserted);
        return this.shape(inserted);
      }

      const updated: Row[] = [];
      for (const row of this.visibleRows()) {
        if (!this.matches(row)) continue;
        Object.assign(row, this.values as Row);
        updated.push(row);
      }
      return this.shape(updated);
    }
  }

  const client = {
    auth: {
      async getUser() {
        if (options.authThrows) throw new TypeError("fetch failed");
        if (options.userId === null) return { data: { user: null }, error: { message: "Auth session missing!" } };
        return { data: { user: { id: options.userId } }, error: null };
      },
    },
    from(table: TableName) {
      return new Query(table);
    },
  } as unknown as DocumentsSupabase;

  return {
    client,
    tables,
    calls,
    writes: () => calls.filter((call) => call.op !== "select"),
  };
}
