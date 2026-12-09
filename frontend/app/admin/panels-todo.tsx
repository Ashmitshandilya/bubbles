"use client";

// Owner to-do: the things only the owner can do, checked live. Names and times only, never a value.

import { Empty, LoadState, Panel, Pill, useAdminQuery } from "./kit";

type Item = { group: string; title: string; ok: boolean; detail: string; how: string | null };
type View = { items: Item[]; open: number; generated_at: string };

export function TodoPanel() {
  const [state, reload] = useAdminQuery<View>("/admin/todo", 60);
  return (
    <LoadState state={state} title="Couldn't load the to-do list" retry={reload} rows={5}>
      {(d) => {
        const groups = [...new Set(d.items.map((i) => i.group))];
        return (
          <>
            <Panel title="Owner to-do" id="todo-title" action={<Pill tone={d.open ? "sun" : "mint"}>{d.open ? `${d.open} to do` : "Nothing to do"}</Pill>}>
              <p className="m-0 text-body-sm text-muted">Checked just now against the live server and database. A name here is never a secret: values are not read into this page.</p>
            </Panel>
            {groups.map((g) => (
              <Panel key={g} title={g} id={`todo-${g}`}>
                {d.items.filter((i) => i.group === g).length === 0 ? <Empty>Nothing here.</Empty> : (
                  <ul className="m-0 list-none divide-y divide-line p-0">
                    {d.items.filter((i) => i.group === g).map((i) => (
                      <li key={i.title} className="py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Pill tone={i.ok ? "mint" : "sun"}>{i.ok ? "Done" : "To do"}</Pill>
                          <span className="font-extrabold [overflow-wrap:anywhere]">{i.title}</span>
                        </div>
                        <p className="m-0 mt-1 text-body-sm text-muted">{i.detail}</p>
                        {i.how && <p className="m-0 mt-1 text-body-sm">{i.how}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ))}
          </>
        );
      }}
    </LoadState>
  );
}
