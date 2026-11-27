export default function App() {
  return (
    <main className="min-h-screen flex flex-col justify-between px-6 py-10 max-w-3xl mx-auto">
      <header className="border-b border-neutral-200 pb-4 flex items-baseline justify-between">
        <span className="text-lg font-semibold tracking-tight text-neutral-900">
          LabelBol
        </span>
        <span className="text-xs font-mono text-neutral-500">v0.1.0</span>
      </header>

      <section className="my-auto py-16 space-y-4">
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-900">
          Workspace initialized
        </h1>
        <p className="text-base text-neutral-600 leading-relaxed max-w-xl">
          The repository <code className="font-mono text-sm bg-neutral-100 px-1.5 py-0.5 rounded">SakshiYeole/labelbol</code> contained only an empty <code className="font-mono text-sm bg-neutral-100 px-1.5 py-0.5 rounded">.gitignore</code> file when imported. A clean React and TypeScript foundation is now running and ready for your source code or feature instructions.
        </p>
      </section>

      <footer className="border-t border-neutral-200 pt-4 text-xs text-neutral-500">
        LabelBol
      </footer>
    </main>
  );
}
