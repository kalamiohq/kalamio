import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import resourcesToBackend from "i18next-resources-to-backend";

import en from "./locales/en/translation.json";

i18n.use(LanguageDetector)
    .use(initReactI18next)
    .use(
        resourcesToBackend(async (language, namespace) => {
            if (language === "hi" && namespace === "translation") {
                const translations =
                    await import("./locales/hi/translation.json");

                return translations.default;
            }

            throw new Error(`Unsupported language: ${language}`);
        }),
    )
    .init({
        resources: {
            en: {
                translation: en,
            },
        },
        partialBundledLanguages: true,
        fallbackLng: "en",
        supportedLngs: ["en", "hi"],
        ns: ["translation"],
        defaultNS: "translation",
        detection: {
            order: ["localStorage", "navigator"],
            lookupLocalStorage: "kalamio-language",
            caches: ["localStorage"],
        },
        interpolation: {
            escapeValue: false,
        },
    })
    .then(() => {
        document.documentElement.lang = i18n.resolvedLanguage || i18n.language;
    });

i18n.on("languageChanged", (language) => {
    document.documentElement.lang = i18n.resolvedLanguage || language;
});

export default i18n;
