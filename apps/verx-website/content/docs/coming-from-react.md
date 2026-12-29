---
title: Coming from React
category: Start
order: 10
description: State, effects, lists, routing and styling: what you know from React, and how it is done in Verx.
---
Verx and React share the main idea: the interface is a function of the state, and a new tree is compared with the old one. The differences are that Verx has no JavaScript and no DOM, that events are return values, and that effects are declared as data.

## The terms

| React | Verx |
| --- | --- |
| Component with props | A function that gets `mut u: ui.Ui` and its arguments |
| `useReducer` | `Model`, `Msg` and `update` |
| `useState` | `u.with_state` for local state |
| `onClick`, `onChange` | The return value of the control |
| `useEffect` with cleanup | `wants`: a job with a key |
| `key` | `u.item(key)` |
| `useContext` | `u.give` and `u.given` |
| TanStack Query | `answers.Book`, see [data and queries](/docs/data) |
| React Router | `routes` and `ui_nav`, see [navigation](/docs/navigation) |
| Tailwind CSS | The same class names, built in |
| Testing Library | `ui_steps`, see [testing](/docs/testing) |
| `npm run dev` | `verx dev` |

## A component with state

```tsx
function Counter() {
  const [count, setCount] = useState(0)
  return (
    <div className="flex items-center gap-2">
      <span className="tabular-nums">{count}</span>
      <button onClick={() => setCount(count + 1)}>More</button>
    </div>
  )
}
```

```blood whole
namespace counting

@derive(bind.Pack)
struct Count { n: i64 = 0 }

pub fn counter(mut u: ui.Ui) {
    u.with_state(Count {}) { mut u, mut s =>
        u.row("items-center gap-2") { mut u =>
            u.text("${s.n}", "tabular-nums")
            if ui_kit.button(mut u, ui_kit.Button { label: "More" }) { s.n += 1 }
        }
    }
}
```

`s` is a mutable value, not a snapshot of one render. There are no stale closures and no setter. `u.row` is a flex container, so `flex` is not needed.

## Events come back as values

In React you pass callbacks down. In Verx a component returns what happened, and the caller decides what it means:

```tsx
<SearchField value={query} onChange={q => dispatch({ type: 'search', q })} />
```

```blood
if search_field(mut u, m.query) is .Some(q) { msg = .Some(.Search(q)) }
```

A callback would have to be stored until the event happens. Blood closures live only as long as the call they are passed to, so this is not possible, and you also never need `useCallback` or `memo` for them.

## Effects become jobs

```tsx
useEffect(() => {
  const abort = new AbortController()
  fetch('/search?q=' + query, { signal: abort.signal })
    .then(r => r.json())
    .then(setResults)
  return () => abort.abort()
}, [query])
```

```blood
fn wants(m: Model) -> Vec<ui_work.Job<Work>> {
    if m.query.is_empty() { [] } else { [ui_work.Job { key: "search:${m.query}", cmd: .Search(m.query.clone()) }] }
}
```

The key takes the place of the dependency array and of the cleanup function. If it changes, the old job is cancelled and its result is dropped. There is no way to forget a dependency *and* keep an effect running, because the job is computed from the state each time.

The function that does the search runs on another thread. Its result is a message, which `update` puts into the model.

## Lists

```tsx
<ul>{todos.map(t => <Todo key={t.id} todo={t} />)}</ul>
```

```blood
u.col("") { mut u =>
    for t in m.todos { u.item("${t.id}") { mut u => todo(mut u, t) } }
}
```

For hundreds of rows use `u.list`, which only creates the visible ones. No extra library is needed.

## Styling

Classes have the names and the values of Tailwind CSS, with variants such as `hover:`, `dark:`, `md:`, `group-hover:` and `@container` queries. They work in native apps too, where no CSS exists: Verx resolves them itself.

Differences you will notice:

- `u.row` and `u.col` replace `flex flex-row` and `flex flex-col`.
- Theme colors are named by purpose: `bg-background`, `text-muted-foreground`, `border-line`, as in shadcn/ui.
- `starting:` and `leaving:` animate elements when they appear and disappear, without a library.
- An unknown class is reported when the app runs in development and in tests.

## The web

In the browser, a Verx app is a WebAssembly module that updates real HTML elements. It can be rendered on a server or ahead of time and then hydrated, like a Next.js page. [Web](/docs/web) has the details. A guest module cannot use npm packages directly; you can wrap a JavaScript widget as a [native control](/docs/native-controls).

## What you will miss, and what you will not

- A native app has no hot module replacement: `verx dev` rebuilds it and opens it again. Only an app whose interface is a [guest](/docs/guests) is updated in place, with its state.
- There is no ecosystem of the size of npm. `ui_kit` and the packages of the framework have to cover more, and you will write more yourself.
- You do not need a bundler, a state library, a query library, a router, a component library or a test runner. They are part of the framework and are released together.

## Where to go next

Start with [Blood in fifteen minutes](/docs/blood-in-fifteen-minutes), then the [tutorial](/docs/tutorial-list).
