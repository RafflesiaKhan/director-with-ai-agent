/**
 * Browser code that puts new words in an OpenFilm page and makes long ones smaller, so nothing
 * reaches further out than it did with the page's own words (a credits roll may well leave the
 * frame). It runs before the page's own script, which may split its words into letters.
 *
 * Some pages shrink their words themselves through `--k` once their script runs. That is done
 * here too while measuring, and then left to the page.
 */
export const SET_PAGE_WORDS = `function setPageWords(texts) {
	var stage = document.getElementById("page");
	var still = document.createElement("style");
	still.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}";
	document.head.appendChild(still);
	var all = Array.from(stage.querySelectorAll("*"));
	function fontSize(el) { return parseFloat(getComputedStyle(el).fontSize); }
	function reach(els) {
		var frame = stage.getBoundingClientRect();
		return els.map(function (el) {
			var box = el.getBoundingClientRect(), inline = getComputedStyle(el).display === "inline";
			return [
				Math.max(0, box.right - frame.right, frame.left - box.left),
				Math.max(0, box.bottom - frame.bottom, frame.top - box.top),
				inline ? 0 : el.scrollWidth - el.clientWidth,
				inline ? 0 : el.scrollHeight - el.clientHeight,
			];
		});
	}
	function setOwn(el, part) { el.style.setProperty("--k", part); }

	var shrinksItself = all.filter(function (el) {
		var size = fontSize(el);
		setOwn(el, 0.5);
		var changes = fontSize(el) < size;
		el.style.removeProperty("--k");
		return changes;
	});
	function total(part) {
		shrinksItself.forEach(function (el) { setOwn(el, part); });
		return reach(all).reduce(function (sum, far) { return sum + far[0] + far[2]; }, 0);
	}
	if (shrinksItself.length) {
		var least = total(0.3);
		for (var part = 1; part > 0.3 && total(part) > least + 1; ) part -= 0.02;
	}

	Object.keys(texts).forEach(function (at) {
		var el = document.querySelector(at);
		if (!el || !texts[at]) return;
		var own = shrinksItself.find(function (one) { return one.contains(el); });
		if (own) {
			var room = own.scrollWidth;
			el.textContent = texts[at];
			if (own.scrollWidth > room)
				setOwn(own, (own.style.getPropertyValue("--k") * room) / own.scrollWidth);
			return;
		}
		var others = all.filter(function (one) { return one === el || !el.contains(one); });
		var before = reach(others);
		// Words in an .ln have a second, animated copy that follows the size of the .ln.
		var sized = el.parentElement.classList.contains("ln") ? [el, el.parentElement] : [el];
		var sizes = sized.map(fontSize);
		function fits() {
			return reach(others).every(function (now, i) {
				return now.every(function (far, side) { return far <= before[i][side] + 1; });
			});
		}
		el.textContent = texts[at];
		for (var part = 1; !fits() && part > 0.2; ) {
			part -= 0.04;
			sized.forEach(function (one, i) { one.style.fontSize = sizes[i] * part + "px"; });
		}
	});
	shrinksItself.forEach(function (el) { el.style.removeProperty("--k"); });
	still.remove();
}`;
