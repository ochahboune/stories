import { useEffect, useRef, useState } from "react";
import Globe from "react-globe.gl";
import type { GlobeMethods } from "react-globe.gl";

interface Dot {
	lat: number;
	lng: number;
	country: string | null;
	ts: number;
	size: number;
}

interface DotsResponse {
	dots: Array<{ lat: number; lon: number; country: string | null; ts: number }>;
}

const MAX_DIAMETER = 420;
const MIN_DIAMETER = 260;
const AUTO_ROTATE_SPEED = 0.5;
const POINT_COLOR = "#ef4444";
const POINT_ALTITUDE = 0.02;

export default function VisitorGlobe3D() {
	const wrapRef = useRef<HTMLDivElement | null>(null);
	const globeRef = useRef<GlobeMethods | undefined>(undefined);
	const [dots, setDots] = useState<Dot[]>([]);
	const [status, setStatus] = useState<string>("جارٍ التحميل…");
	const [size, setSize] = useState<number>(MAX_DIAMETER);

	// Responsive sizing: track the wrapper's available inline width and
	// clamp the canvas to [MIN, MAX]. On phones this stops the fixed 420px
	// canvas from bleeding past the viewport.
	useEffect(() => {
		const el = wrapRef.current;
		if (!el) return;
		const compute = () => {
			const available = el.clientWidth || window.innerWidth || MAX_DIAMETER;
			const next = Math.max(MIN_DIAMETER, Math.min(MAX_DIAMETER, Math.floor(available)));
			setSize(next);
		};
		compute();
		const ro = new ResizeObserver(compute);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	useEffect(() => {
		let cancelled = false;
		fetch("/api/visits/dots", { credentials: "same-origin" })
			.then((r) => (r.ok ? (r.json() as Promise<DotsResponse>) : null))
			.then((body) => {
				if (cancelled || !body) return;
				const raw = Array.isArray(body.dots) ? body.dots : [];
				const mapped = raw
					.filter((d) => typeof d.lat === "number" && typeof d.lon === "number")
					.map((d) => ({
						lat: d.lat,
						lng: d.lon,
						country: d.country,
						ts: d.ts,
						size: 0.4,
					}));
				setDots(mapped);
				setStatus(
					mapped.length === 0
						? "لا توجد زيارات بعد"
						: `${mapped.length} زيارة أخيرة`,
				);
			})
			.catch(() => {
				if (!cancelled) setStatus("تعذّر تحميل الزيارات");
			});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		const g = globeRef.current;
		if (!g) return;
		// Center on North Africa / Middle East so Arab-world dots sit near center.
		g.pointOfView({ lat: 25, lng: 20, altitude: 2.2 }, 0);
		const controls = g.controls();
		if (controls) {
			controls.autoRotate = true;
			controls.autoRotateSpeed = AUTO_ROTATE_SPEED;
			controls.enableZoom = false;
		}
	}, [size]);

	return (
		<div className="visitor-globe-3d">
			<div
				ref={wrapRef}
				className="globe-canvas-wrap"
				style={{ width: "100%", maxWidth: MAX_DIAMETER, height: size }}
			>
				<Globe
					ref={globeRef}
					width={size}
					height={size}
					backgroundColor="rgba(0,0,0,0)"
					globeImageUrl="//unpkg.com/three-globe/example/img/earth-night.jpg"
					bumpImageUrl="//unpkg.com/three-globe/example/img/earth-topology.png"
					atmosphereColor="#3b82f6"
					atmosphereAltitude={0.18}
					pointsData={dots}
					pointLat={(d: object) => (d as Dot).lat}
					pointLng={(d: object) => (d as Dot).lng}
					pointColor={() => POINT_COLOR}
					pointAltitude={POINT_ALTITUDE}
					pointRadius={(d: object) => (d as Dot).size}
					pointsMerge={false}
					pointLabel={(d: object) => {
						const dot = d as Dot;
						return dot.country ? `<div dir="ltr">${dot.country}</div>` : "";
					}}
					enablePointerInteraction
				/>
			</div>
			<p className="globe-status" aria-live="polite">
				{status}
			</p>
		</div>
	);
}
