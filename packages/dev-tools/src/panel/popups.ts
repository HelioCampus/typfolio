import { createContext } from 'react';

/**
 * Where the panel's popups go, such as a select's list: its root element, inside its shadow root, so they get the
 * panel's theme. Without one, a popup goes in the page's `<body>`, or at best beside the root, outside its theme.
 */
export const PopupContainer = createContext<HTMLElement | null>(null);
