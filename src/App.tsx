import { useEffect, useState } from "react";
import { Finder } from "./components/Finder";
import { LessonView } from "./components/LessonView";
import { PAGES, Sidebar } from "./components/Sidebar";
import { Close, Logo, Menu, Moon, Search, Sun } from "./components/icons";
import { all } from "./lessons";
import { useHash, useTheme } from "./lib/store";
import { voice } from "./lib/voice";
import { CalcPage } from "./pages/CalcPage";
import { LabPage } from "./pages/LabPage";
import { MapPage } from "./pages/MapPage";
import { PinoutPage } from "./pages/PinoutPage";
import { PracticePage } from "./pages/PracticePage";

export default function App() {
  const hash = useHash();
  const [theme, flip] = useTheme();
  const [menu, setMenu] = useState(false);
  const [find, setFind] = useState(false);

  const [id = "", stepRaw] = hash.split("/");
  const lesson = all.find((l) => l.id === id);
  const step = Number(stepRaw) || 1;
  const page = id === "pinout" || id === "calculators" || id === "practice" || id === "lab" ? id : "";

  useEffect(() => {
    const names: Record<string, string> = { pinout: "Blue Pill pinout", calculators: "Calculators", practice: "Practice", lab: "Simulator" };
    const name = lesson?.title ?? names[page];
    document.title = name ? `${name} | STM32 Visualized` : "STM32 Visualized: how the microcontroller works, step by step";
  }, [lesson, page]);

  useEffect(() => setMenu(false), [hash]);
  useEffect(() => {
    if (!lesson && page !== "lab") voice.clear();
  }, [lesson, page]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setFind(true);
      } else if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <button className="iconbtn navtoggle" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label={menu ? "Close course contents" : "Open course contents"}>
          {menu ? <Close /> : <Menu />}
        </button>
        <a className="brand" href="#/">
          <Logo />
          STM32 Visualized
        </a>
        <nav className="nav" aria-label="Main">
          {PAGES.map(([p, n]) => (
            <a key={p} href={`#/${p}`} aria-current={p === page ? "page" : undefined}>
              {n}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 max-[760px]:ml-0">
          <button className="searchbtn" onClick={() => setFind(true)} aria-label="Search lessons">
            <Search />
            <span>Search lessons</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button className="iconbtn" onClick={flip} aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}>
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
        </div>
      </header>
      {page ? (
        <>
          <div className="only-drawer">
            <Sidebar open={menu} onNavigate={() => setMenu(false)} />
            {menu && <div className="scrim" onClick={() => setMenu(false)} />}
          </div>
          {page === "lab" ? <LabPage id={stepRaw ?? ""} /> : page === "pinout" ? <PinoutPage /> : page === "calculators" ? <CalcPage /> : <PracticePage />}
        </>
      ) : (
        <main className={`lesson ${lesson ? "" : "is-map"}`}>
          <Sidebar current={lesson?.id} open={menu} onNavigate={() => setMenu(false)} />
          {menu && <div className="scrim" onClick={() => setMenu(false)} />}
          {lesson ? <LessonView key={lesson.id} lesson={lesson} step={step} /> : <MapPage />}
        </main>
      )}
      <Finder open={find} onClose={() => setFind(false)} />
    </div>
  );
}
