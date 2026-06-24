Page({
  data: {
    width: 300,
    height: 300,
    renderWidth: 300,
    renderHeight: 300,
  },
  onLoad() {
    const info = wx.getSystemInfoSync();
    const width = info.windowWidth;
    const height = 300; // CSS 布局高度是 300px
    // 性能优化：限制最大物理像素比（DPI）为 2.0。大部分高分屏（如 3.0 / 4.0）渲染开销极大，限制在 2.0 既能保证视网膜级别的清晰度，又能大幅提升滑动帧率和响应速度。
    const dpi = Math.min(info.pixelRatio || 2, 2.0);
    this.setData({
      width, height,
      renderWidth: width * dpi,
      renderHeight: height * dpi
    });
  },
})