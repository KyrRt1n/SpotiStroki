function StrokiEditor({ initial, onSave, onCancel }) {
  const R = Spicetify.React;
  const h = R.createElement;
  const [raw, setRaw] = R.useState(initial || "");
  const [marks, setMarks] = R.useState(null);
  const [error, setError] = R.useState("");
  const { rows, timed, partial } = R.useMemo(() => {
    const rows = raw.split(/\r\n?|\n/).map(s => s.trim()).filter(Boolean);
    const timed = StrokiProvider.parseLrc(raw).some(line => line.text.trim());
    // Never silently drop unmarked lines from a partially timed paste.
    const partial = timed && rows.some(s =>
      !/^\[\d{1,3}:[0-5]?\d(?:[.:]\d{1,3})?\]/.test(s) && !/^\[[^\]]+\]$/.test(s)
    );
    return { rows, timed, partial };
  }, [raw]);

  function button(text, action, primary = false, disabled = false) {
    return h("button", {
      type: "button",
      className: primary ? "stk-button stk-primary" : "stk-button",
      disabled,
      onClick: action
    }, text);
  }

  function timestamp(ms) {
    const pad = n => String(n).padStart(2, "0");
    return pad(Math.floor(ms / 60000)) + ":" + pad(Math.floor(ms / 1000) % 60)
      + "." + String(ms % 1000).padStart(3, "0");
  }

  function changeMarks(next) {
    setError("");
    setMarks(next);
  }

  function markLine() {
    const ms = Math.round(Spicetify.Player.getProgress());
    if (!Number.isFinite(ms) || ms < 0) {
      setError("Запустите трек и попробуйте ещё раз.");
    } else if (marks.length && ms <= marks[marks.length - 1]) {
      setError("Следующая строка должна начинаться позже предыдущей. Продолжите трек или отмените последнюю метку.");
    } else {
      changeMarks([...marks, ms]);
    }
  }

  function save() {
    const lrc = marks
      ? rows.map((row, i) => "[" + timestamp(marks[i]) + "] " + row).join("\n")
      : raw.trim();
    if (!onSave(lrc)) setError("Не удалось сохранить текст для этого трека. Проверьте разметку и свободное место в хранилище.");
  }

  const alert = error && h("p", { className: "stk-editor-error", role: "alert" }, error);
  if (!marks) {
    return h("section", { className: "stroki-editor" },
      h("label", { htmlFor: "stk-editor-raw" }, "Текст песни"),
      h("p", null, "Вставьте текст или LRC. Без разметки сохранятся заголовки и пустые строки. Сохранение заменит ваш текст для этого трека."),
      h("textarea", {
        id: "stk-editor-raw",
        value: raw,
        spellCheck: false,
        placeholder: "[00:12.50] Первая строка\n[00:16.00] Вторая строка",
        onChange: event => { setRaw(event.target.value); setError(""); },
        onKeyDown: event => event.stopPropagation()
      }),
      partial && h("p", { className: "stk-editor-error" }, "Часть строк без времени. Добавьте им метки или уберите все метки для ручной разметки."),
      alert,
      h("div", { className: "stk-editor-actions" },
        button(timed ? "Сохранить" : "Сохранить текст", save, true, !rows.length || partial || (!timed && !StrokiSelection.rowTexts(raw).length)),
        !timed && button("Начать разметку", () => changeMarks([]), false, !rows.length),
        button("Отмена", onCancel)
      )
    );
  }

  const i = marks.length;
  const done = i === rows.length;
  return h("section", { className: "stroki-editor" },
    h("strong", null, "Разметка по строкам"),
    h("p", null, done
      ? "Все строки отмечены. Сохраните разметку для этого трека."
      : "Запустите трек с начала. Нажимайте «Отметить строку» в момент, когда звучат её первые слова."),
    h("div", { className: "stk-editor-preview", "aria-live": "polite" },
      h("small", null, done ? "Готово" : "Строка " + (i + 1) + " из " + rows.length),
      i > 0 && h("p", null, h("time", null, timestamp(marks[i - 1])), "  ", rows[i - 1]),
      !done && h("strong", null, rows[i]),
      rows[i + 1] && h("p", null, rows[i + 1])
    ),
    alert,
    h("div", { className: "stk-editor-actions" },
      done ? button("Сохранить", save, true) : button("Отметить строку", markLine, true),
      button("Отменить метку", () => changeMarks(marks.slice(0, -1)), false, !i),
      button(i ? "Сбросить метки" : "К тексту", () => changeMarks(null)),
      button("Отмена", onCancel)
    )
  );
}
