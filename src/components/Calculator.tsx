
import { useEffect, useMemo, useState } from "react";
import {
  Delete,
  Minus,
  Plus,
  History,
  Moon,
  Sun,
  Copy,
  Trash2,
  ChevronDown,
  ChevronUp,
  Sigma,
  Radio,
  CaseSensitive,
} from "lucide-react";



type Mode = "standard" | "scientific" | "programmer";
type Theme = "dark" | "light";
type AngleMode = "DEG" | "RAD";

const STORAGE_KEYS = {
  theme: "calc_theme",
  history: "calc_history",
  mode: "calc_mode",
  angle: "calc_angle",
  memory: "calc_memory",
} as const;

const formatNumber = (n: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 12 }).format(n);

const sanitize = (raw: string) => {
  // Replace display symbols to JS ops
  let s = raw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\^/g, "**")
    .trim();

  // Whitelist check by stripping allowed tokens and checking residue
  const residue = s
    .replace(/Math\.(sin|cos|tan|log|sqrt)/g, "")
    .replace(/\bPI\b|\bE\b/g, "")
    .replace(/[0-9+\-*/().,\s%]/g, "");
  if (residue.length > 0) throw new Error("Invalid characters");
  return s;
};

const wrapTrig = (expr: string, angle: AngleMode) => {
  if (angle === "RAD") return expr;
  const wrap = (fn: string, inner: string) =>
    `Math.${fn}((${inner}) * Math.PI / 180)`;
  return expr
    .replace(/Math\.sin\(([^()]*)\)/g, (_m, inner) => wrap("sin", inner))
    .replace(/Math\.cos\(([^()]*)\)/g, (_m, inner) => wrap("cos", inner))
    .replace(/Math\.tan\(([^()]*)\)/g, (_m, inner) => wrap("tan", inner));
};

const percentTransform = (expr: string) =>
  expr.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");

const safeEval = (expr: string) => {
  // eslint-disable-next-line no-new-func
  return Function('"use strict"; return (' + expr + ");")();
};

export default function CalculatorApp() {
  const [input, setInput] = useState<string>("0");
  const [preview, setPreview] = useState<string>("");
  const [mode, setMode] = useState<Mode>(
    () => (localStorage.getItem(STORAGE_KEYS.mode) as Mode) || "standard"
  );
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(STORAGE_KEYS.theme) as Theme) || "dark"
  );
  const [angle, setAngle] = useState<AngleMode>(
    () => (localStorage.getItem(STORAGE_KEYS.angle) as AngleMode) || "DEG"
  );
  const [history, setHistory] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.history);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [memory, setMemory] = useState<number>(() => {
    const m = localStorage.getItem(STORAGE_KEYS.memory);
    return m ? Number(m) : 0;
  });

  // --- FIX: derive sci pad visibility from mode + a user toggle ---
  const [sciExpanded, setSciExpanded] = useState<boolean>(mode === "scientific");
  const showSci = mode === "scientific" && sciExpanded;

  useEffect(() => localStorage.setItem(STORAGE_KEYS.theme, theme), [theme]);
  useEffect(() => localStorage.setItem(STORAGE_KEYS.mode, mode), [mode]);
  useEffect(() => localStorage.setItem(STORAGE_KEYS.angle, angle), [angle]);
  useEffect(
    () => localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(history)),
    [history]
  );
  useEffect(() => localStorage.setItem(STORAGE_KEYS.memory, String(memory)), [memory]);

  // Collapse or expand sci pad automatically on mode change
  useEffect(() => {
    setSciExpanded(mode === "scientific"); // default expanded when entering scientific; hidden otherwise
  }, [mode]);

  // Keyboard support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onEquals();
        return;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        onBackspace();
        return;
      }
      if (e.key.toLowerCase() === "c" && (e.ctrlKey || e.metaKey)) {
        navigator.clipboard.writeText(input);
        return;
      }
      const map: Record<string, string> = { "*": "×", "/": "÷" };
      const k = map[e.key] || e.key;
      if (/[0-9+\-().]/.test(k)) append(k);
      if (k === "×" || k === "÷") append(k);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [input]);

  // Live preview
  useEffect(() => {
    try {
      const expr = percentTransform(
        wrapTrig(
          sanitize(input)
            .replace(/\bPI\b/g, "Math.PI")
            .replace(/\bE\b/g, "Math.E")
            .replace(/√/g, "Math.sqrt"),
          angle
        )
      );
      if (!expr) {
        setPreview("");
        return;
      }
      const val = safeEval(expr);
      if (typeof val === "number" && isFinite(val)) setPreview(formatNumber(val));
      else setPreview("");
    } catch {
      setPreview("");
    }
  }, [input, angle]);

  // helpers
  const append = (v: string) => {
    setInput((prev) => {
      if (prev === "0" && /[0-9(]/.test(v)) return v;
      if (prev === "0" && v === ".") return "0.";
      return prev + v;
    });
  };
  const onClear = () => setInput("0");
  const onClearEntry = () => {
    const cut = input.replace(/([0-9.]+|\)|\(|[+\-×÷^%])\s*$/, "");
    setInput(cut.length ? cut : "0");
  };
  const onBackspace = () =>
    setInput((prev) => (prev.length > 1 ? prev.slice(0, -1) : "0"));
  const onUnary = (type: "negate" | "square") => {
    const m = input.match(/(-?\d+(\.\d+)?)\s*$/);
    if (!m) return;
    const num = m[1];
    const start = input.slice(0, m.index);
    if (type === "negate") setInput(start + `(-${num})`);
    if (type === "square") setInput(start + `(${num}^2)`);
  };
  const onPercent = () => append("%");
  const onCopy = () => navigator.clipboard.writeText(input);
  const onPaste = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt) return;
      setInput((i) => (i === "0" ? txt : i + txt));
    } catch {}
  };
  const onEquals = () => {
    try {
      const expr = percentTransform(
        wrapTrig(
          sanitize(input)
            .replace(/\bPI\b/g, "Math.PI")
            .replace(/\bE\b/g, "Math.E")
            .replace(/√/g, "Math.sqrt"),
          angle
        )
      );
      const result = safeEval(expr);
      if (!isFinite(result)) throw new Error("Invalid");
      setHistory((prev) => [`${input} = ${result}`, ...prev].slice(0, 20));
      setInput(String(result));
      setPreview("");
    } catch {
      setInput("Error");
      setPreview("");
    }
  };

  const lastAnswer = useMemo(() => {
    if (!history.length) return "";
    const parts = history[0].split("=");
    return parts[1] ? parts[1].trim() : "";
  }, [history]);
  const onANS = () => {
    if (!lastAnswer) return;
    setInput((i) => (i === "0" ? lastAnswer : i + lastAnswer));
  };

  const parenBalance = useMemo(() => {
    const open = (input.match(/\(/g) || []).length;
    const close = (input.match(/\)/g) || []).length;
    const diff = open - close;
    if (diff === 0) return "ok";
    return diff > 0 ? `+${diff}` : `${diff}`;
  }, [input]);

  // Memory ops
  const onMC = () => setMemory(0);
  const onMR = () => setInput((i) => (i === "0" ? String(memory) : i + String(memory)));
  const onMPlus = () => {
    const val = Number(preview || input);
    if (!isNaN(val)) setMemory((m) => m + val);
  };
  const onMMinus = () => {
    const val = Number(preview || input);
    if (!isNaN(val)) setMemory((m) => m - val);
  };
  const onMS = () => {
    const val = Number(preview || input);
    if (!isNaN(val)) setMemory(val);
  };

  // Programmer conversions & 32-bit toggler
  const numberValue = useMemo(() => {
    try {
      const expr = percentTransform(sanitize(input));
      const val = safeEval(expr.replace(/×/g, "*").replace(/÷/g, "/"));
      const parsed = parseInt(String(val), 10);
      return isNaN(parsed) ? null : parsed;
    } catch {
      return null;
    }
  }, [input]);

  const [bitValue, setBitValue] = useState<number>(0);
  useEffect(() => {
    if (numberValue !== null && isFinite(numberValue)) {
      const signed32 = numberValue | 0;
      setBitValue(signed32);
    }
  }, [numberValue]);
  const toggleBit = (pos: number) => {
    const next = bitValue ^ (1 << pos);
    setBitValue(next);
    setInput(String(next | 0));
  };

  // Persist theme class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [theme]);

  const ThemedShell = ({ children }: { children: React.ReactNode }) => (
    <div className={theme === "dark" ? "bg-gray-950 text-gray-100" : "bg-gray-100 text-gray-900"}>
      <div className="min-h-screen">
        {/* Header */}
        <header className="sticky top-0 z-10 backdrop-blur-md bg-black/20 dark:bg-white/10 border-b border-white/10">
          <div className="mx-auto max-w-7xl px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Sigma className="opacity-90" />
              <span className="font-semibold tracking-wide">Calculator Pro</span>
              <span className="text-xs opacity-70">Standard • Scientific • Programmer</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                className="rounded-lg px-3 py-2 hover:bg-white/10 transition"
                title="Toggle Theme"
              >
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </div>
        </header>
        {children}
        <footer className="py-6 text-center text-xs opacity-60">Built with ❤️ — Calculator Pro</footer>
      </div>
    </div>
  );

  return (
    <ThemedShell>
      <main className="mx-auto max-w-7xl p-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left panel */}
          <aside className="lg:col-span-3 space-y-4">
            <div className="rounded-2xl p-4 shadow-lg border border-white/10 bg-white/5">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Modes</h3>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {(["standard", "scientific", "programmer"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`rounded-lg px-3 py-2 text-sm border transition ${
                      mode === m
                        ? "bg-blue-600 text-white border-blue-500"
                        : "hover:bg-white/10 border-white/10"
                    }`}
                  >
                    {m[0].toUpperCase() + m.slice(1)}
                  </button>
                ))}
              </div>

              {/* Angle selection only matters for trig (Standard also allowed) */}
              <div className="mt-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm opacity-80">Angle</h4>
                  <Radio size={16} className="opacity-60" />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(["DEG", "RAD"] as const).map((a) => (
                    <button
                      key={a}
                      onClick={() => setAngle(a)}
                      className={`rounded-lg px-3 py-2 text-sm border transition ${
                        angle === a
                          ? "bg-purple-600 text-white border-purple-500"
                          : "hover:bg-white/10 border-white/10"
                      }`}
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>

              {/* Memory & clipboard */}
              <div className="mt-4">
                <div className="text-sm opacity-80">Memory</div>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  <button className="btn-s" onClick={onMC}>MC</button>
                  <button className="btn-s" onClick={onMR}>MR</button>
                  <button className="btn-s" onClick={onMPlus}>M+</button>
                  <button className="btn-s" onClick={onMMinus}>M-</button>
                  <button className="btn-s" onClick={onMS}>MS</button>
                </div>
                <div className="mt-2 text-xs opacity-70">M: {formatNumber(memory)}</div>
              </div>

              <div className="mt-4">
                <div className="text-sm opacity-80">Clipboard</div>
                <div className="mt-2 flex gap-2">
                  <button className="btn-s flex items-center gap-1" onClick={onCopy}>
                    <Copy size={14} /> Copy
                  </button>
                  <button className="btn-s" onClick={onPaste}>Paste</button>
                </div>
              </div>
            </div>

            {/* History */}
            <div className="rounded-2xl p-4 shadow-lg border border-white/10 bg-white/5">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History size={16} className="opacity-80" />
                  <h3 className="font-semibold">History</h3>
                </div>
                {history.length > 0 && (
                  <button
                    className="text-xs opacity-80 hover:opacity-100 flex items-center gap-1"
                    onClick={() => setHistory([])}
                    title="Clear history"
                  >
                    <Trash2 size={14} /> Clear
                  </button>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
                {history.length === 0 && (
                  <div className="text-xs opacity-60">No history yet.</div>
                )}
                {history.map((h, i) => (
                  <div
                    key={i}
                    className="cursor-pointer rounded-md px-2 py-1 hover:bg-white/10 text-sm"
                    onClick={() => setInput(h.split("=")[1].trim())}
                    title="Click to reuse result"
                  >
                    {h}
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* Center: Calculator */}
          <section className={mode === "programmer" ? "lg:col-span-6" : "lg:col-span-9"}>
            <div className="rounded-3xl p-4 md:p-6 shadow-2xl border border-white/10 bg-gradient-to-br from-white/10 to-white/5 backdrop-blur">
              {/* Display */}
              <div className="rounded-2xl p-4 md:p-5 bg-black/20 dark:bg-white/10 shadow-inner">
                <div className="flex items-center justify-between text-xs opacity-70 font-mono">
                  <span className="break-all min-h-[16px]">{input}</span>
                  <span
                    className={
                      parenBalance === "ok" ? "text-emerald-400" : "text-amber-400"
                    }
                    title="Parentheses balance (open-close)"
                  >
                    {parenBalance}
                  </span>
                </div>
                <div className="mt-1 text-3xl md:text-4xl font-mono text-right">
                  {preview || " "}
                </div>
              </div>

              {/* Function strip */}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn-s" onClick={onClear}>C</button>
                <button className="btn-s" onClick={onClearEntry}>CE</button>
                <button className="btn-s" onClick={onBackspace}>⌫</button>
                <button className="btn-s" onClick={() => append("÷")}>÷</button>
                <button className="btn-s" onClick={() => append("×")}>×</button>
                <button className="btn-s" onClick={() => append("-")}>−</button>
                <button className="btn-s" onClick={() => append("+")}>+</button>
                <button className="btn-s" onClick={() => append("(")}>(</button>
                <button className="btn-s" onClick={() => append(")")}>)</button>
                <button className="btn-s" onClick={onPercent}>%</button>
                <button className="btn-s" onClick={() => append(".")}>.</button>
                <button className="btn-s" onClick={() => append("0")}>0</button>
                <button className="btn-s" onClick={() => onUnary("negate")}>+/-</button>
                <button className="btn-s" onClick={() => append("^")}>^</button>
                <button className="btn-s" onClick={() => append("√")}>√</button>
                <button className="btn-s" onClick={onANS}>ANS</button>
                {mode === "scientific" && (
                  <button className="btn-s" onClick={() => setSciExpanded((s) => !s)}>
                    {showSci ? <span className="inline-flex items-center gap-1"><ChevronUp size={14}/>Hide Sci</span>
                              : <span className="inline-flex items-center gap-1"><ChevronDown size={14}/>Show Sci</span>}
                  </button>
                )}
                <button className="btn-primary ml-auto" onClick={onEquals}>=</button>
              </div>

              {/* Scientific pad (only in Scientific mode) */}
              {showSci && (
                <div className="mt-3 grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">
                  {[
                    "(", ")", "^", "√",
                    "sin", "cos", "tan", "log",
                    "PI", "E", "%", "x²",
                  ].map((key) => {
                    const onPress = () => {
                      if (key === "sin") return append("Math.sin(");
                      if (key === "cos") return append("Math.cos(");
                      if (key === "tan") return append("Math.tan(");
                      if (key === "log") return append("Math.log(");
                      if (key === "PI") return append("PI");
                      if (key === "E") return append("E");
                      if (key === "%") return onPercent();
                      if (key === "x²") return onUnary("square");
                      if (key === "√") return append("√");
                      append(key);
                    };
                    return (
                      <button key={key} onClick={onPress} className="btn-k">
                        {key}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Numpad */}
              <div className="mt-4 grid grid-cols-4 gap-3">
                {["7","8","9","÷","4","5","6","×","1","2","3","-","+/-","0",".","+"].map((k) => {
                  const map: Record<string, () => void> = {
                    "÷": () => append("÷"),
                    "×": () => append("×"),
                    "-": () => append("-"),
                    "+": () => append("+"),
                    ".": () => append("."),
                    "+/-": () => onUnary("negate"),
                  };
                  const act = map[k] || (() => append(k));
                  return (
                    <button key={k} onClick={act} className="btn-xl">
                      {k}
                    </button>
                  );
                })}
                <button onClick={onEquals} className="btn-eq col-span-4">=</button>
              </div>
            </div>
          </section>

          {/* Right: Programmer (only in Programmer mode) */}
          {mode === "programmer" && (
            <aside className="lg:col-span-3 space-y-4">
              <div className="rounded-2xl p-4 shadow-lg border border-white/10 bg-white/5">
                <div className="flex items-center gap-2">
                  <CaseSensitive size={16} className="opacity-80" />
                  <h3 className="font-semibold">Programmer</h3>
                </div>

                {numberValue == null ? (
                  <div className="mt-3 text-sm opacity-70">
                    Enter a value to see base conversions.
                  </div>
                ) : (
                  <>
                    <div className="mt-3 space-y-1 text-sm font-mono">
                      <div className="flex justify-between"><span>DEC</span><span>{numberValue}</span></div>
                      <div className="flex justify-between"><span>HEX</span><span>{(numberValue >>> 0).toString(16).toUpperCase()}</span></div>
                      <div className="flex justify-between"><span>OCT</span><span>{(numberValue >>> 0).toString(8)}</span></div>
                      <div className="flex justify-between"><span>BIN</span><span className="break-all">{(numberValue >>> 0).toString(2)}</span></div>
                    </div>

                    {/* 32-bit toggler */}
                    <div className="mt-4">
                      <div className="text-xs opacity-70 mb-1">32-bit view (toggle bits)</div>
                      <div className="grid grid-cols-8 gap-1">
                        {Array.from({ length: 32 }, (_, i) => 31 - i).map((pos) => {
                          const on = ((bitValue >>> pos) & 1) === 1;
                          return (
                            <button
                              key={pos}
                              title={`Bit ${pos}`}
                              onClick={() => toggleBit(pos)}
                              className={`text-xs rounded px-1.5 py-1 border ${
                                on ? "bg-green-600/80 text-white border-green-500" : "bg-white/10 border-white/10"
                              }`}
                            >
                              {on ? "1" : "0"}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 text-xs opacity-70 font-mono">Value: {bitValue}</div>
                    </div>
                  </>
                )}
              </div>

              {/* Tips */}
              <div className="rounded-2xl p-4 shadow-lg border border-white/10 bg-white/5">
                <div className="text-sm font-semibold mb-2">Tips</div>
                <ul className="text-xs opacity-80 space-y-1 list-disc pl-4">
                  <li>Use <span className="font-mono">sin(…)</span>, <span className="font-mono">cos(…)</span>, <span className="font-mono">tan(…)</span> with {angle}.</li>
                  <li>Press <span className="font-mono">=</span> or hit <span className="font-mono">Enter</span> to evaluate.</li>
                  <li><span className="font-mono">Ctrl/Cmd + C</span> copies the current input.</li>
                  <li>Click a history line to reuse its result.</li>
                </ul>
              </div>
            </aside>
          )}
        </div>
      </main>
    </ThemedShell>
  );
}

/* ---------- Tailwind helper classes (drop in your globals) ----------

*/
