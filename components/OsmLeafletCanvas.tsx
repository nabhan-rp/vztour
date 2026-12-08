'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Destination, OsmContribution } from '@/lib/types';

interface OsmLeafletCanvasProps {
  destinations: Destination[];
  contributions: OsmContribution[];
  selectedCenter: [number, number];
  selectedZoom: number;
  pickedPoint: [number, number] | null;
  onMapClick: (lat: number, lng: number) => void;
  routeGeometry?: Array<[number, number]>;
  originPoint?: [number, number] | null;
}

function createPinIcon(color: string, ringColor: string) {
  return L.divIcon({
    className: 'vz-tour-pin',
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:${color};border:3px solid ${ringColor};box-shadow:0 2px 8px rgba(0,0,0,0.45);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export default function OsmLeafletCanvas({
  destinations,
  contributions,
  selectedCenter,
  selectedZoom,
  pickedPoint,
  onMapClick,
  routeGeometry,
  originPoint,
}: OsmLeafletCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onClickRef = useRef(onMapClick);
  useEffect(() => {
    onClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: selectedCenter,
      zoom: selectedZoom,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      onClickRef.current(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // Mount Leaflet once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo(selectedCenter, selectedZoom, { duration: 0.65 });
  }, [selectedCenter, selectedZoom]);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    const curatedIcon = createPinIcon('#2563eb', '#ffffff');
    const communityIcon = createPinIcon('#14b8a6', '#ffffff');
    const draftIcon = createPinIcon('#f59e0b', '#ffffff');
    const originIcon = createPinIcon('#10b981', '#ffffff');

    // Draw OSRM navigation polyline when active in PWA mode
    if (routeGeometry && routeGeometry.length >= 2) {
      const outerLine = L.polyline(routeGeometry, {
        color: '#1d4ed8',
        weight: 7,
        opacity: 0.45,
      });
      const innerLine = L.polyline(routeGeometry, {
        color: '#00f5d4',
        weight: 4,
        opacity: 0.95,
      });
      outerLine.addTo(group);
      innerLine.addTo(group);
    }

    if (originPoint) {
      const originMarker = L.marker(originPoint, { icon: originIcon });
      originMarker.bindPopup(
        `Titik Keberangkatan (PWA OSRM): ${originPoint[0].toFixed(4)}, ${originPoint[1].toFixed(4)}`
      );
      originMarker.addTo(group);
    }

    for (const dest of destinations) {
      const marker = L.marker([dest.lat, dest.lng], { icon: curatedIcon });
      const popupEl = document.createElement('div');
      popupEl.style.maxWidth = '240px';
      const titleEl = document.createElement('strong');
      titleEl.textContent = dest.name;
      const metaEl = document.createElement('div');
      metaEl.style.fontSize = '12px';
      metaEl.style.marginTop = '4px';
      metaEl.textContent = `${dest.region}, ${dest.country} · ${dest.osmTag}`;
      const descEl = document.createElement('p');
      descEl.style.fontSize = '12px';
      descEl.style.marginTop = '6px';
      descEl.textContent = dest.summaryId;
      popupEl.append(titleEl, metaEl, descEl);
      marker.bindPopup(popupEl);
      marker.addTo(group);
    }

    for (const pin of contributions) {
      const marker = L.marker([pin.lat, pin.lng], { icon: communityIcon });
      const popupEl = document.createElement('div');
      popupEl.style.maxWidth = '240px';
      const titleEl = document.createElement('strong');
      titleEl.textContent = pin.name;
      const metaEl = document.createElement('div');
      metaEl.style.fontSize = '12px';
      metaEl.style.marginTop = '4px';
      metaEl.textContent = `Kontribusi OSM · ${pin.osmTag}`;
      const descEl = document.createElement('p');
      descEl.style.fontSize = '12px';
      descEl.style.marginTop = '6px';
      descEl.textContent = pin.description;
      popupEl.append(titleEl, metaEl, descEl);
      marker.bindPopup(popupEl);
      marker.addTo(group);
    }

    if (pickedPoint) {
      const draftMarker = L.marker(pickedPoint, { icon: draftIcon });
      draftMarker.bindPopup(`Titik dipilih: ${pickedPoint[0].toFixed(5)}, ${pickedPoint[1].toFixed(5)}`);
      draftMarker.addTo(group);
    }
  }, [destinations, contributions, pickedPoint, routeGeometry, originPoint]);

  return (
    <div
      ref={containerRef}
      data-testid="osm-map-canvas"
      className="h-[460px] w-full rounded-xl border border-slate-200 bg-slate-900 dark:border-[#242936] lg:h-[560px]"
    />
  );
}
