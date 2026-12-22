import * as R from 'react/jsx-dev-runtime'
import { withDates } from './with-dates'

export const Fragment = R.Fragment
export const jsxDEV = (type: any, props: any, ...rest: any[]) => (R as any).jsxDEV(type, withDates(type, props), ...rest)
