// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  devtools: { enabled: true },
  css: ["~/assets/css/main.css"],
  app: {
    head: {
      title: "SSR + p5.js Benchmark — Vue",
      meta: [
        {
          name: "description",
          content: "Teste de impacto do SSR em assets generativos com p5.js",
        },
      ],
    },
  },
});
