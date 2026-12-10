import {
  createHighlighterCore,
  type GrammarState,
  type HighlighterCore,
  type ThemeRegistration,
} from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import lightPlusTheme from "shiki/themes/light-plus.mjs"

const APICENTER_SHIKI_THEME_NAME = "apicenter-light"

const APICENTER_SHIKI_THEME: ThemeRegistration = {
  ...lightPlusTheme,
  name: APICENTER_SHIKI_THEME_NAME,
  type: "light",
  colors: {
    ...lightPlusTheme.colors,
    "editor.background": "#ffffff",
    "editor.foreground": "#000000",
  },
}

const languages = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
}

const aliases: Record<string, keyof typeof languages> = {
  js: "javascript",
  cjs: "javascript",
  commonjs: "javascript",
  jsonc: "json",
  mysql: "sql",
  postgres: "sql",
  postgresql: "sql",
  sqlite: "sql",
}

let highlighter: Promise<HighlighterCore> | undefined

function getHighlighter() {
  highlighter ??= createHighlighterCore({
    themes: [APICENTER_SHIKI_THEME],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })

  return highlighter
}

function getLanguage(language: string): keyof typeof languages | null {
  const name = language.trim().toLowerCase()

  if (name in languages) {
    return name as keyof typeof languages
  }
  if (name in aliases) {
    return aliases[name]
  }
  if (name.includes("json")) return "json"
  if (name.includes("sql")) return "sql"
  if (name.includes("javascript") || name.includes("commonjs")) return "javascript"

  return null
}

export async function loadHighlighter(language: string) {
  const lang = getLanguage(language)

  if (!lang) {
    return null
  }

  const shiki = await getHighlighter()

  if (!shiki.getLoadedLanguages().includes(lang)) {
    await shiki.loadLanguage(languages[lang])
  }

  return {
    highlight(code: string, state?: GrammarState) {
      const tokens = shiki.codeToTokens(code, {
        lang,
        theme: APICENTER_SHIKI_THEME_NAME,
        grammarState: state,
      }).tokens

      return {
        lines: tokens.map((line) =>
          line.map((token, index) => {
            const isItalic = Boolean(token.fontStyle && (token.fontStyle & 1))
            const style =
              token.color || isItalic
                ? {
                    ...(token.color ? { color: token.color } : {}),
                    ...(isItalic ? { fontStyle: "italic" as const } : {}),
                  }
                : undefined

            return (
              <span key={index} style={style}>
                {token.content}
              </span>
            )
          })
        ),
        state: shiki.getLastGrammarState(tokens),
      }
    },
  }
}

export async function highlightCode(code: string, language: string) {
  const instance = await loadHighlighter(language)

  return instance ? instance.highlight(code).lines : null
}
