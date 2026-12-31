# Roadfinity on Windows

Use `npm.cmd run dev` for the local server and `node --test tests/*.test.js`
for tests. Both run without Python.

In the Windows Codex sandbox, the user-installed Python directory can be
inaccessible even when Windows can run it directly. Avoid invoking bare
`python`, `python3` or `py` there. For Python utilities in bundled PowerShell,
use the interpreter alongside its own DLLs, for example

```powershell
$python = Join-Path $PSHOME '..\..\python\python.exe'
if (Test-Path -LiteralPath $python) {
    & $python -I -c "import sys; print(sys.version)"
}
```

If that runtime is unavailable, use Node.js or PowerShell for project tasks.
