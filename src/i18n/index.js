const en = require("./en.json");
const ja = require("./ja.json");

const locales = { en, ja };
const SUPPORTED_LANGUAGES = Object.keys(locales);
const DEFAULT_LANGUAGE = "ja";

let currentLang = DEFAULT_LANGUAGE;

function setLanguage(lang) {
  if (SUPPORTED_LANGUAGES.includes(lang)) {
    currentLang = lang;
  }
}

function getLanguage() {
  return currentLang;
}

function t(key, params) {
  const dict = locales[currentLang] || locales[DEFAULT_LANGUAGE];
  let text = dict[key] || locales.en[key] || key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{{${k}}}`, v);
    }
  }
  return text;
}

module.exports = { setLanguage, getLanguage, t, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE };
