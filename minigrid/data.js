/* Shared sample data for the MiniGrid demos (window.demoData). */
(function () {
	"use strict";

	var FIRST = ["Alice", "Bob", "Carol", "Dave", "Erin", "Frank", "Grace", "Hugo", "Isla", "Jonas", "Keiko", "Liam", "Mona", "Nils", "Olivia", "Pete"];
	var LAST = ["Fumarola", "Nilsen", "Danvers", "Chen", "Kowalski", "Osei", "Hopper", "Lindqvist", "Murphy", "Weber", "Tanaka", "O'Brien", "Rossi", "Kim", "Novak", "Silva"];
	var CITIES = ["Rome", "Oslo", "Boston", "Vancouver", "Kraków", "Accra", "New York", "Malmö", "Dublin", "Leipzig", "Osaka", "Perth"];

	function seeded(seed) { // tiny deterministic PRNG so demos are reproducible
		var s = seed >>> 0;
		return function () {
			s = (s * 1664525 + 1013904223) >>> 0;
			return s / 4294967296;
		};
	}

	window.demoData = function (n, seed) {
		var rand = seeded(seed || 42);
		var rows = [];
		for (var i = 0; i < n; i++) {
			var year = 2015 + Math.floor(rand() * 9);
			var month = String(1 + Math.floor(rand() * 12)).padStart(2, "0");
			var day = String(1 + Math.floor(rand() * 28)).padStart(2, "0");
			var activity = [];
			for (var j = 0; j < 12; j++) activity.push(Math.round(rand() * 20));
			// sawtooth ramp: climbs in steps of 2-4, resets to ~0 when it tops out
			var ramp = [], level = Math.round(rand() * 4);
			for (var k = 0; k < 16; k++) {
				ramp.push(level);
				level += 2 + Math.floor(rand() * 3);
				if (level > 20) level = Math.round(rand() * 2); // reset
			}
			// two full sine periods, +/-10, for the bipolar wave column
			var sine = [];
			for (var s = 0; s < 24; s++) sine.push(Math.round(Math.sin(s / 24 * Math.PI * 4) * 10));
			rows.push({
				id: i + 1,
				name: FIRST[Math.floor(rand() * FIRST.length)] + " " + LAST[Math.floor(rand() * LAST.length)],
				age: 22 + Math.floor(rand() * 38),
				city: CITIES[Math.floor(rand() * CITIES.length)],
				score: Math.round(rand() * 1000) / 10,
				joined: year + "-" + month + "-" + day,
				activity: activity,
				ramp: ramp,
				sine: sine,
			});
		}
		return rows;
	};

	window.demoColumns = function () {
		return [
			{ key: "name", title: "Name", width: 170 },
			{ key: "age", title: "Age", width: 70, num: true },
			{ key: "city", title: "City", width: 140 },
			{ key: "score", title: "Score", width: 90, num: true },
			{ key: "joined", title: "Joined", width: 110 },
		];
	};
})();