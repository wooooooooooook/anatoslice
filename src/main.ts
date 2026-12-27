import './styles.css';
import { AppUI } from './ui/AppUI.ts';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root element');
}

const app = new AppUI(root);

window.addEventListener('beforeunload', () => {
  app.dispose();
});
