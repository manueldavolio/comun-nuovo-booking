"use client";

import { useEffect, useRef } from 'react';
import { mountCollaudo } from '../../../public/centri/collaudo.mjs';

export default function Collaudo() {
  const root = useRef(null);
  useEffect(() => mountCollaudo(root.current), []);
  return <>
    <link rel="stylesheet" href="/centri/base.css" />
    <link rel="stylesheet" href="/centri/admin.css" />
    <link rel="stylesheet" href="/centri/collaudo.css" />
    <div id="courts" data-collaudo="" ref={root}>
      <p className="co-loading" role="status">Collaudo in sola lettura · Verifica accesso…</p>
    </div>
  </>;
}
