import {createElement} from 'react';
import {renderToString} from 'react-dom/server';

// Send the same homepage the browser will render, even on a slow first visit.
export async function renderHome(server){
  const {App}=await server.ssrLoadModule('/src/site.jsx');
  return renderToString(createElement(App,{initialPage:'home'}));
}
