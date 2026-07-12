# Push this extension to GitHub (via Claude Code)

Do this from a terminal **in this folder**:

```
cd "C:\Users\ozumb\Videos\Captures\Testing\manga-translator"
claude
```

Then paste this instruction to Claude Code:

> Delete the broken `.git` folder in this directory, then initialize a fresh git repo,
> commit everything, and push it to a NEW public GitHub repo called
> `manga-comic-translator` on my account. Use the GitHub CLI (`gh`) if it's available.

---

## What Claude Code will run (for reference)

```bash
# 1. remove the broken repo folder left over from an earlier attempt
rm -rf .git

# 2. fresh repo
git init
git add -A
git commit -m "Manga/Comic Translator (free): OCR + auto source detect + translate overlay"
git branch -M main

# 3a. easiest — GitHub CLI creates the repo and pushes in one step
gh repo create manga-comic-translator --public --source=. --remote=origin --push

# 3b. OR, without gh: create an empty repo at https://github.com/new first, then
git remote add origin https://github.com/<your-username>/manga-comic-translator.git
git push -u origin main
```

## Before you start
- Be signed in to GitHub on your machine. If not, run once: `gh auth login`
  (or, for the plain-git path, use a Personal Access Token as the password —
  GitHub → Settings → Developer settings → Personal access tokens).

## Notes
- Repo is ~27 MB; the biggest file is `vendor/eng.traineddata.gz` (~11 MB), well under
  GitHub's 100 MB per-file limit — a normal push works, no Git LFS needed.
- You can delete `manga-translator.bundle` and this `push.md` before committing if you
  don't want them in the repo (or leave them — they're harmless).
```
