// camera.js - 拍照/照片上传辅助
const Camera = {
  renderPreview(container, photoUrls) {
    container.innerHTML = '';
    (photoUrls || []).forEach((url) => {
      const img = document.createElement('img');
      img.src = url;
      container.appendChild(img);
    });
  },
};
