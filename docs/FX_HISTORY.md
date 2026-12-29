# fx.history：撤销、重做和自动保存

一份文档的历史，放在界面的模型里。只在一个线程里用，是纯数据，不需要任何权限。例子：`probes/fx_notes` 里正在写的那条笔记。

```blood
pub struct Model { doc: fx.history.History<Drawing> }          // fx.history.new(drawing)，刚打开时算已保存

// update
.Drag(x)  => { let _ = m.doc.change(fx.history.Step { name: "Move", group: "drag" }) { mut d => d.x = x } }
.Dropped  => m.doc.seal()
.Undo     => { let _ = m.doc.undo() }
.Saved(n) => m.doc.mark_saved(n)

// view：没有可撤销的就是 None，菜单项据此变灰
m.doc.now()  m.doc.to_undo()  m.doc.to_redo()  m.doc.is_saved()

// wants：停手一秒后自动保存
if !m.doc.is_saved() {
    jobs.push(ui_work.Job { key: "save@${m.doc.stamp()}", cmd: Work.Save(m.doc.now().to_owned(), m.doc.stamp()), after: std.time.seconds(1) })
}
```

- **合成一步**：连着几次改动的 `group` 相同，就只算一步，例如拖动和打字。`seal`、撤销、重做、换一个 `group` 都会结束这一组。
- **没有变化不算一步**：放进去的值和现在相等时什么都不做，之前撤销的内容仍能重做。
- **是否已保存**：每次改动得到一个新的 `stamp`，撤销回去就是原来的那个。所以撤销到上次保存的样子，也算已保存；保存期间又改了，就不算。
- **打开另一份文档**：`stamp` 会重新从 0 数起，所以保存任务的 key 里要带上文档的名字，上一份的结果才不会记到这一份上。还没保存的上一份要先存。
- **内存**：默认记 100 步，每一步都是完整的一份值，不适合几兆大的内容。步数由 `new` 的第二个参数定。
- **系统文本框**有自己的撤销，两边不相通。

Effect 没有对应的模块。只要两个值之间的差异，例如发给别人或写进日志，用 `fx.schema` 的 `diff` 和 `JsonPatch`。
