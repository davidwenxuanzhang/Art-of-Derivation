---
sidebar_label: Format
sidebar_position: 3
title: Format
--- 

> This project is built on [Docusaurus](https://docusaurus.io) and deployed on GitHub Pages, with its source code available on [GitHub](https://github.com/davidwenxuanzhang/Art-of-Derivation). Detailed format information is provided below.

## Document Format and Storage Structure

- All documents are stored as Markdown files and use either the `.md` or `.mdx` extension.
- All document file names are capitalized and connected using hyphens (`-`).
- All documents are stored under the `docs` directory, organized by `sidebars.js`.
- All referenced images (such as `.jpg`, `.png`, `.svg`) are stored in the `static/img` directory.

## Markdown Format

- All documents start with the [front matter](https://docusaurus.io/docs/markdown-features#front-matter) to ensure a consistent format and navigation.
- For more details, refer to [Markdown Features | Docusaurus](https://docusaurus.io/docs/markdown-features).

## Math Format

- All mathematical expressions are rendered using KaTeX with `remark-math` and follow standard $\LaTeX$ syntax. 

### <span className="math-keyword">Derivation</span> Format

- All <span className="math-keyword">Derivation</span> processes are placed in collapsible blocks, implemented using `<details>`+`<summary>`.
- All <span className="math-keyword">Derivation</span> processes are completed with `\blacksquare` ($\blacksquare$), indicating Q.E.D. (_quod erat demonstrandum_), meaning "that which was to be demonstrated".
- <span className="math-keyword">Derivation</span> processes are often organized using the `align*` environment.

### Admonition Format

:::note Note
The Gray Admonition provides extra and unnecessary notes and information.
:::

:::tip Definition
The Green Admonition provides definitions of the given topic.
:::

:::info Property, Identity, Solution...
The Blue Admonition provides Properties, Identities, Solutions, and so on that are **NOT** designed to show the collapsible <span className="math-keyword">Derivation</span> process.
:::

<details>
<summary><span className="math-keyword">Derivation</span></summary>

The collapsible Admonition provides a detailed process for <span className="math-keyword">Derivation</span>.
</details>

:::warning Question
The Orange Admonition highlights questions for examples.
:::

:::danger Warning
The Red Admonition provides information that is important to know. 
:::

## Theme Format

- The theme color of this project is <span style={{ color: '#6a5cf0' }}>**Violet**</span> (`#6a5cf0`) in light mode and <span style={{ color: '#ff67ff' }}>**Magenta**</span> (`#ff67ff`) in dark mode.  
- The theme color is exclusively reserved for <span className="math-keyword">Derivation</span> and its related concepts, rather than for decorative styling.  

## Favicon

The idea of the favicon came from $\because$ (`$\because$`) and $\therefore$ (`$\therefore$`).
