import * as R from 'react/jsx-runtime'
import { withDates } from './with-dates'

/**
 * Every page is built through this file (jsxImportSource in vite.config.ts), so a date can never appear on screen in
 * another style: ISO dates in text become DD/MM/YYYY, and date boxes show the same.
 */
export const Fragment = R.Fragment
export const jsx = (type: any, props: any, key?: any) => R.jsx(type, withDates(type, props), key)
export const jsxs = (type: any, props: any, key?: any) => R.jsxs(type, withDates(type, props), key)
