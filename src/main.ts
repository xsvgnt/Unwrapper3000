import './style.css';
import { App } from './ui/app.ts';
import { initPwa } from './ui/pwa.ts';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) {
  new App(root).mount();
}

initPwa();
