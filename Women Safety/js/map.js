
// Initialize the Leaflet map
const map = L.map("map").setView([18.5204, 73.8567], 12);

// Load OpenStreetMap tiles
L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        referrerPolicy: "strict-origin-when-cross-origin"
    }
).addTo(map);

// Store current location marker
let currentLocationMarker = null;


// Display current location on map
function showCurrentLocation(latitude, longitude) {

    const location = [latitude, longitude];

    map.setView(location, 16);

    if (currentLocationMarker) {
        currentLocationMarker.setLatLng(location);
    } else {
        currentLocationMarker = L.marker(location).addTo(map);
    }

    currentLocationMarker
        .bindPopup("Your current location")
        .openPopup();
}


// Request browser location permission
function getCurrentLocation() {

    if (!navigator.geolocation) {
        alert("Geolocation is not supported by your browser.");
        return;
    }

    navigator.geolocation.getCurrentPosition(

        function (position) {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            showCurrentLocation(latitude, longitude);

            const startInput = document.getElementById("startLocation");

            if (startInput) {
                startInput.value =
                    latitude.toFixed(6) + ", " +
                    longitude.toFixed(6);
            }
        },

        function (error) {

            let message = "Unable to retrieve your location.";

            if (error.code === error.PERMISSION_DENIED) {
                message = "Location permission was denied. Please allow location access.";
            } else if (error.code === error.POSITION_UNAVAILABLE) {
                message = "Your location is currently unavailable.";
            } else if (error.code === error.TIMEOUT) {
                message = "Location request timed out. Please try again.";
            }

            alert(message);
        },

        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0
        }
    );
}


// Current location buttons
const currentLocationBtn =
    document.getElementById("currentLocationBtn");

const locateOnMapBtn =
    document.getElementById("locateOnMapBtn");

if (currentLocationBtn) {
    currentLocationBtn.addEventListener("click", getCurrentLocation);
}

if (locateOnMapBtn) {
    locateOnMapBtn.addEventListener("click", getCurrentLocation);
}


// Make map available to other frontend scripts
window.safeHerMap = map;
