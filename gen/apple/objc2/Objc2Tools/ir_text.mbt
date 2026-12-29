///|
/// The IR as tab-separated lines, for `tools/bindgen` (Blood).
/// A tab inside a block encode becomes `¦`.
///
/// ```text
/// class   name super|- framework
/// method  +|- selector name          then `ret`, then its `arg`s
/// fn      name                       then `ret`, then its `arg`s
/// fn      @struct:name               its fields as `arg`s, its size as the spelling of `ret`; of any framework
/// ret     spelling encode nullability
/// arg     name spelling encode nullability
/// const   name value encode group options text
/// conform class protocol
/// doc     key text                   lines parted by `¶`; keys as in `doc.mbt`
/// ```
fn HeaderIr::to_text(self : HeaderIr, config : TranslationConfig) -> String {
  let applied = infer_anon_enum_groups(config.apply(self), config)
  let state = blood_state_new()
  let names = class_names_with_methods(applied.classes)
  for k, _ in config.external_class {
    names.set(k, true)
  }
  blood_fitted_ops_into(state, applied, config, names)
  let out = StringBuilder()
  fn cell(s : String) -> String {
    let b = StringBuilder()
    for c in s {
      b.write_char(
        match c {
          '\t' => '¦'
          '\n' | '\r' => ' '
          _ => c
        },
      )
    }
    b.to_string()
  }
  fn ty(t : TypeIr) -> String {
    "\{cell(t.spelling)}\t\{cell(t.encode)}\t\{t.nullability.unwrap_or("-")}\n"
  }
  fn signature(ret : TypeIr, args : Array[ArgIr]) -> Unit {
    out.write_string("ret\t\{ty(ret)}")
    for a in args {
      out.write_string("arg\t\{cell(a.name)}\t\{ty(a.ty)}")
    }
  }
  for c in applied.classes {
    out.write_string(
      "class\t\{c.name}\t\{c.super_name.unwrap_or("-")}\t\{c.framework}\n",
    )
    for m in c.methods {
      let name = state.fitted_ops
        .get(blood_fitted_key(c.name, m.class_method, m.selector))
        .unwrap_or("-")
      let sign = if m.class_method { "+" } else { "-" }
      out.write_string("method\t\{sign}\t\{m.selector}\t\{name}\n")
      signature(m.return_ty, m.args)
    }
  }
  for f in applied.functions {
    if f.name.has_prefix("@conforms:") {
      match f.name["@conforms:".length():].to_owned().split_once(":") {
        Some((c, p)) => out.write_string("conform\t\{c}\t\{p}\n")
        None => ()
      }
    } else {
      out.write_string("fn\t\{f.name}\n")
      signature(f.return_ty, f.args)
    }
  }
  for c in applied.constants {
    out.write_string(
      "const\t\{c.name}\t\{c.value}\t\{c.encode}\t\{cell(c.group)}\t\{c.options}\t\{cell(c.text)}\n",
    )
  }
  for k, text in applied.docs {
    let lines = text.split("\n").map(l => cell(l.to_owned())).collect()
    out.write_string("doc\t\{cell(k)}\t\{lines.join("¶")}\n")
  }
  out.to_string()
}
