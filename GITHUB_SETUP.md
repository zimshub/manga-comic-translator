# Put this on your GitHub

I built the extension and made the first commit, but I can't push to your GitHub for you
(that needs your login, which only you should enter). Pick whichever option is easiest —
each takes under a minute.

> ⚠️ Note: there's a leftover, broken `.git` folder in this directory that I couldn't
> delete (Windows permissions). **Option C below avoids it entirely** by cloning the clean
> bundle into a new folder — it's the recommended path. If you prefer Option A/B, first
> delete the `.git` folder here (File Explorer → show hidden items → delete `.git`).

---

## Option A — GitHub CLI (easiest, one command to create + push)

If you have the [GitHub CLI](https://cli.github.com/) (`gh`) installed and logged in
(`gh auth login`):

```bash
cd "C:\Users\ozumb\Videos\Captures\Testing\manga-translator"
git init
git add -A
git commit -m "Manga/Comic Translator (free): OCR + auto source detect + translate overlay"
git branch -M main
gh repo create manga-comic-translator --public --source=. --remote=origin --push
```

That creates the repo on your account and pushes it. Done.

---

## Option B — Plain git (create the repo on the website first)

1. Go to https://github.com/new and create an empty repo named **manga-comic-translator**
   (no README, no .gitignore — keep it empty).
2. Then run:

```bash
cd "C:\Users\ozumb\Videos\Captures\Testing\manga-translator"
git init
git add -A
git commit -m "Manga/Comic Translator (free): OCR + auto source detect + translate overlay"
git branch -M main
git remote add origin https://github.com/<your-username>/manga-comic-translator.git
git push -u origin main
```

(When it asks for a password, use a **Personal Access Token**, not your account password —
GitHub → Settings → Developer settings → Personal access tokens.)

---

## Option C — Use my exact commit (keeps the detailed commit message)

I saved the whole repo, with history, as `manga-translator.bundle` in this folder.

```bash
cd "C:\Users\ozumb\Videos\Captures\Testing"
git clone manga-translator\manga-translator.bundle manga-comic-translator
cd manga-comic-translator
git remote add origin https://github.com/<your-username>/manga-comic-translator.git
git push -u origin main
```

(You can delete `manga-translator.bundle` after pushing.)

---

### Notes
- Repo size is ~27 MB. The biggest file is `vendor/eng.traineddata.gz` (~11 MB) — well under
  GitHub's 100 MB per-file limit, so a normal push works (no Git LFS needed).
- If you'd rather keep the repo small, add `vendor/` to `.gitignore` and note in the README
  that users run the bundling step — but then it won't load unpacked straight from a clone.
