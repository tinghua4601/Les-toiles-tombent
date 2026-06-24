Component({
  properties: {
    modelUrl: {
      type: String,
      value: ''
    },
    width: {
      type: Number,
      value: 300
    },
    height: {
      type: Number,
      value: 300
    },
    enableZoom: {
      type: Boolean,
      value: true
    },
    enableRotate: {
      type: Boolean,
      value: true
    },
    enablePan: {
      type: Boolean,
      value: true
    },
    scale: {
      type: Number,
      value: 1
    },
    rotateSpeed: {
      type: Number,
      value: 1.0
    },
    zoomSpeed: {
      type: Number,
      value: 1.0
    }
  },
  data: (() => {
    try {
      const info = wx.getSystemInfoSync();
      const dpi = Math.min(info.pixelRatio || 2, 2.0); // 性能优化
      const width = info.windowWidth || 375;
      const height = 300; 
      return {
        loaded: false,
        width: width,
        height: height,
        renderWidth: width * dpi,
        renderHeight: height * dpi,
        cameraPosition: "0 1 5",
        isZoomed: false
      };
    } catch (e) {
      return {
        loaded: false,
        width: 375,
        height: 300,
        renderWidth: 750,
        renderHeight: 600,
        cameraPosition: "0 1 5",
        isZoomed: false
      };
    }
  })(),
  lifetimes: {
    ready() {
      // 自动查询外部 CSS 容器实际赋予该组件的占位尺寸
      wx.createSelectorQuery().in(this).select('#xr-scene').boundingClientRect(rect => {
        if (rect && rect.width && rect.height) {
          try {
            const dpi = Math.min(wx.getSystemInfoSync().pixelRatio || 2, 2.0);
            this.setData({
              width: rect.width,
              height: rect.height,
              renderWidth: rect.width * dpi,
              renderHeight: rect.height * dpi
            });
            console.log(`自适应尺寸重绘成功：width=${rect.width}px, height=${rect.height}px`);
          } catch (e) {
            console.error('获取物理像素比失败：', e);
          }
        }
      }).exec();

      // JS 强制注入控制器速度参数，绕过 WXML 字符串解析与热更新失效的问题
      try {
        if (this.scene) {
          const camera = this.scene.getNodeById('camera');
          if (camera) {
            const orbitControl = camera.getComponent('camera-orbit-control');
            if (orbitControl) {
              orbitControl.rotateSpeed = this.properties.rotateSpeed || 1.0;
              orbitControl.zoomSpeed = this.properties.zoomSpeed || 1.0;
              console.log('已强制注入轨道控制器速度：rotateSpeed =', orbitControl.rotateSpeed);
            }
          }
        }
      } catch (e) {
        console.error('强制注入速度失败：', e);
      }
    }
  },
  methods: {
    handleReady({detail}) {
      this.scene = detail.value;
      console.log('XR场景准备就绪');
    },
    handleProgress(e) {
      console.log('模型加载进度：', e.detail);
    },
    handleLoaded(e) {
      console.log('资源包加载成功：', e.detail);
      this.setData({ loaded: true });
      wx.showToast({ title: '加载成功', icon: 'success' });
    },
    handleError(e) {
      console.error('资源包加载失败：', e.detail);
      wx.showToast({ title: '加载失败', icon: 'error' });
    },
    handleGLTFLoaded(e) {
      console.log('GLTF模型解析并加载完成', e.detail);
    },
    handleTap(e) {
      const now = Date.now();
      const lastTap = this.lastTapTime || 0;
      this.lastTapTime = now;
      
      if (now - lastTap < 300) { // 双击检测 (小于 300ms)
        this.toggleZoom();
      }
    },
    toggleZoom() {
      if (!this.properties.enableZoom) return; // 禁用缩放时不触发
      
      const isZoomed = this.data.isZoomed || false;
      const nextZoomed = !isZoomed;
      const nextPos = nextZoomed ? "0 1 2.5" : "0 1 5";
      
      this.setData({
        isZoomed: nextZoomed,
        cameraPosition: nextPos
      });

      // 动态控制轨道控制器距离
      try {
        if (this.scene) {
          const camera = this.scene.getNodeById('camera');
          if (camera) {
            const orbitControl = camera.getComponent('camera-orbit-control');
            console.log('获取到的控制器实例：', orbitControl);
            if (orbitControl) {
              // 尝试直接修改轨道相机的视距参数
              if (orbitControl.distance !== undefined) {
                orbitControl.distance = nextZoomed ? 2.5 : 5;
              } else if (orbitControl.radius !== undefined) {
                orbitControl.radius = nextZoomed ? 2.5 : 5;
              } else if (orbitControl.setData) {
                orbitControl.setData({
                  distance: nextZoomed ? 2.5 : 5
                });
              }
            }
          }
        }
      } catch (err) {
        console.error('修改控制器视距失败：', err);
      }
      
      wx.showToast({
        title: nextZoomed ? '双击放大' : '恢复视角',
        icon: 'none',
        duration: 1000
      });
    }
  }
})
