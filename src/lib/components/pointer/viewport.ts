export function isPointerInViewport({ clientX, clientY }: MouseEvent) {
	return (
		!document.hidden &&
		document.hasFocus() &&
		clientX >= 0 &&
		clientY >= 0 &&
		clientX < window.innerWidth &&
		clientY < window.innerHeight
	);
}

export function listenForPointerExit(clear: () => void, options: AddEventListenerOptions) {
	const capture = { ...options, capture: true };
	const clearOnBoundary = (event: MouseEvent) => {
		if (event.relatedTarget === null) clear();
	};

	window.addEventListener('pointerout', clearOnBoundary, capture);
	window.addEventListener('mouseout', clearOnBoundary, capture);
	document.documentElement.addEventListener('pointerleave', clear, options);
	window.addEventListener('pointercancel', clear, options);
	window.addEventListener('blur', clear, options);
	window.addEventListener('resize', clear, options);
	window.addEventListener('pagehide', clear, options);
	document.addEventListener('visibilitychange', clear, options);
	document.addEventListener('fullscreenchange', clear, options);
}
