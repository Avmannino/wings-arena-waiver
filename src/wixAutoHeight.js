// Must match MESSAGE_TYPE in the GSC Wix custom element (gsc-vite-embed).
const MESSAGE_TYPE = "GSC_VITE_HEIGHT";

function getContentHeight(container) {
  const rect = container.getBoundingClientRect();

  return Math.ceil(
    Math.max(
      container.scrollHeight,
      container.offsetHeight,
      rect.height
    )
  );
}

export function initWixAutoHeight() {
  if (
    typeof window === "undefined" ||
    window.parent === window
  ) {
    return;
  }

  const container =
    document.querySelector(".page-container");

  if (!container) {
    return;
  }

  let lastHeight = 0;
  let animationFrame = null;
  let forcePending = false;
  let disposed = false;

  const sendHeight = (force = false) => {
    if (disposed) {
      return;
    }

    forcePending = forcePending || force;

    if (animationFrame !== null) {
      return;
    }

    animationFrame =
      window.requestAnimationFrame(() => {
        animationFrame = null;

        const forceSend = forcePending;
        forcePending = false;

        const height =
          getContentHeight(container);

        if (
          !Number.isFinite(height) ||
          height <= 0
        ) {
          return;
        }

        if (
          !forceSend &&
          height === lastHeight
        ) {
          return;
        }

        lastHeight = height;

        window.parent.postMessage(
          {
            type: MESSAGE_TYPE,
            height,
            pathname: window.location.pathname,
          },
          "*"
        );
      });
  };

  const handleChange = () => sendHeight();

  const handleLoad = () => sendHeight(true);

  // =========================================
  // RESIZE OBSERVER
  // =========================================

  const resizeObserver =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(handleChange)
      : null;

  if (resizeObserver) {
    resizeObserver.observe(container);
  }

  // =========================================
  // MUTATION OBSERVER
  // =========================================

  const mutationObserver =
    new MutationObserver(handleChange);

  mutationObserver.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });

  // =========================================
  // WINDOW EVENTS
  // =========================================

  window.addEventListener(
    "resize",
    handleChange
  );

  window.addEventListener(
    "load",
    handleLoad
  );

  document.addEventListener(
    "load",
    handleChange,
    true
  );

  document.addEventListener(
    "error",
    handleChange,
    true
  );

  // =========================================
  // INITIAL HEIGHT MEASUREMENTS
  // =========================================

  sendHeight(true);

  const timeoutIds = [
    50,
    100,
    250,
    500,
    1000,
    2000,
    3000,
  ].map((delay) =>
    window.setTimeout(
      handleLoad,
      delay
    )
  );

  // =========================================
  // FONT LOADING
  // =========================================

  if (document.fonts?.ready) {
    document.fonts.ready
      .then(handleLoad)
      .catch(() => {});
  }

  // =========================================
  // CLEANUP
  // =========================================

  return () => {
    disposed = true;

    if (resizeObserver) {
      resizeObserver.disconnect();
    }

    mutationObserver.disconnect();

    window.removeEventListener(
      "resize",
      handleChange
    );

    window.removeEventListener(
      "load",
      handleLoad
    );

    document.removeEventListener(
      "load",
      handleChange,
      true
    );

    document.removeEventListener(
      "error",
      handleChange,
      true
    );

    timeoutIds.forEach((id) => {
      window.clearTimeout(id);
    });

    if (animationFrame !== null) {
      window.cancelAnimationFrame(
        animationFrame
      );
    }
  };
}