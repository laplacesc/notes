<script setup lang="ts" name="TeekLayoutProvider">
import { onMounted, nextTick, watch } from "vue";
import { useRouter, useData, getScrollOffset, withBase } from "vitepress";
import Teek from "vitepress-theme-teek";
import CalendarCard from "./CalendarCard.vue";
import ContributeChart from "./ContributeChart.vue";
import NotFound from "./404.vue";

const router = useRouter();
const { isDark, theme } = useData();

// Teek 只在路由切换时重载 giscus，切换明暗模式需手动通知 iframe
watch(isDark, (dark) => {
  document
    .querySelector<HTMLIFrameElement>("iframe.giscus-frame")
    ?.contentWindow?.postMessage(
      {
        giscus: {
          setConfig: { theme: theme.value.comment.options.theme(dark) },
        },
      },
      "https://giscus.app"
    );
});

/**
 * Scroll to the element matching the current URL hash, after DOM settles.
 * This fixes hash-anchor scroll on page refresh for Cloudflare Pages,
 * where the initial static HTML (index.html) doesn't contain the target page content.
 */
function scrollToHash() {
  if (!location.hash) return;
  const id = decodeURIComponent(location.hash).slice(1);
  const target = document.getElementById(id);
  if (target) {
    // 与 VitePress 内部 scrollTo 保持一致的计算公式:
    // targetTop = absPos - getScrollOffset() + targetPadding
    const targetPadding = parseInt(
      window.getComputedStyle(target).paddingTop,
      10
    );
    const targetTop =
      window.scrollY +
      target.getBoundingClientRect().top -
      getScrollOffset() +
      targetPadding;
    window.scrollTo(0, targetTop);
  }
}

// Handle initial page load: scroll after Vue has rendered the page content
onMounted(() => {
  nextTick(() => {
    scrollToHash();
  });
});

// Handle in-app route changes (e.g. clicking a nav link with hash)
watch(
  () => router.route.path,
  () => {
    nextTick(() => {
      scrollToHash();
    });
  }
);
</script>

<template>
  <Teek.Layout>
    <template #teek-home-banner-name="{ name }">
      <img class="home-banner-logo" :src="withBase('/site/logo.svg')" alt="" />
      <h1 class="tk-banner-content__title">{{ name }}</h1>
    </template>

    <template #teek-archives-top-before>
      <ContributeChart />
    </template>

    <template #teek-home-card-my-after>
      <CalendarCard />
    </template>

    <template #not-found>
      <NotFound />
    </template>
  </Teek.Layout>
</template>

<style lang="scss">
.home-banner-logo {
  display: block;
  width: clamp(96px, 14vw, 160px);
  margin: 0 auto 16px;
  filter: drop-shadow(0 8px 24px rgba(0, 0, 0, 0.35));
}

.tk-my.is-circle-bg {
  margin-bottom: 20px;

  .tk-my__avatar.circle-rotate {
    margin-top: 200px;
  }
}
</style>
