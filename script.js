// Initialize the map
const map = L.map("map", {
  closePopupOnClick: false, // allow multiple popups open at once
  minZoom: 1,               // do not allow zooming out beyond this
}).setView([20, 0], 2); // center on world

// Add the OpenStreetMap tile layer
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

// Form elements
const form = document.getElementById("trip-form");
const titleInput = document.getElementById("trip-title");
const descriptionInput = document.getElementById("trip-description");
const imageUrlInput = document.getElementById("trip-image-url");
const pdfUrlInput = document.getElementById("trip-pdf-url");
const fileInput = document.getElementById("trip-file");
const latInput = document.getElementById("trip-lat");
const lngInput = document.getElementById("trip-lng");
const saveButton = document.getElementById("save-trip");

// Search elements
const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-query");

// Trip list element (sidebar thumbnails)
const tripListElement = document.getElementById("trip-list");

// Layout / sidebar toggle
const appLayout = document.querySelector(".app-layout");
const toggleSidebarButton = document.getElementById("toggle-sidebar");

// Featured image panel
const featuredImageTitle = document.getElementById("featured-image-title");
const featuredImageFrame = document.getElementById("featured-image-frame");

// Keep track of markers and trips
let markers = [];
let currentClickMarker = null;

// Each trip: { id, title, description, imageUrl, pdfUrl, uploadedFileUrl, uploadedFileType, marker }
let trips = [];
let nextTripId = 1;
let currentEditingTripId = null;

// For the current form session only: object URL for chosen file
let currentUploadedFileUrl = null;
let currentUploadedFileType = null;

// Helper: enable/disable save button depending on whether we have coordinates
function updateSaveButtonState() {
  const hasCoords = latInput.value && lngInput.value;
  saveButton.disabled = !hasCoords;
}

// Sidebar toggle behavior
if (toggleSidebarButton && appLayout) {
  toggleSidebarButton.addEventListener("click", () => {
    const collapsed = appLayout.classList.toggle("sidebar-collapsed");
    toggleSidebarButton.textContent = collapsed ? "Show journal" : "Hide journal";

    // Recalculate map size after layout change
    setTimeout(() => {
      map.invalidateSize();
    }, 200);
  });
}

// Handle file selection
fileInput.addEventListener("change", () => {
  // Revoke old object URL if any
  if (currentUploadedFileUrl) {
    URL.revokeObjectURL(currentUploadedFileUrl);
    currentUploadedFileUrl = null;
    currentUploadedFileType = null;
  }

  const file = fileInput.files[0];
  if (!file) {
    return;
  }

  currentUploadedFileUrl = URL.createObjectURL(file);
  currentUploadedFileType = file.type || "";
});

// When user clicks on the map, set coordinates, drop a temporary marker,
// and gently highlight the form
map.on("click", (event) => {
  const { lat, lng } = event.latlng;
  setLocationFromCoords(lat, lng);
});

// Central helper to set coordinates and marker from given lat/lng
function setLocationFromCoords(lat, lng) {
  latInput.value = lat.toFixed(6);
  lngInput.value = lng.toFixed(6);
  updateSaveButtonState();

  // If there is already a click marker, move it; otherwise create one
  if (currentClickMarker) {
    currentClickMarker.setLatLng([lat, lng]);
  } else {
    currentClickMarker = L.marker([lat, lng], { opacity: 0.7 }).addTo(map);
  }

  // Center map on this location (a bit closer)
  map.setView([lat, lng], 8);

  // Briefly highlight the form so user notices
  form.classList.add("pulse");
  setTimeout(() => form.classList.remove("pulse"), 600);
}

// Handle location search
searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const query = searchInput.value.trim();
  if (!query) {
    alert("Please type a place to search for.");
    return;
  }

  try {
    // Use Nominatim (OpenStreetMap) geocoding API
    const url =
      "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
      encodeURIComponent(query);

    const response = await fetch(url, {
      headers: {
        "Accept-Language": "en",
      },
    });

    if (!response.ok) {
      throw new Error("Network response was not ok");
    }

    const results = await response.json();

    if (!results || results.length === 0) {
      alert("No results found for that place. Try a more specific name.");
      return;
    }

    const place = results[0];
    const lat = parseFloat(place.lat);
    const lon = parseFloat(place.lon);

    if (isNaN(lat) || isNaN(lon)) {
      alert("Could not read location coordinates from result.");
      return;
    }

    // Set coordinates, move map, and drop temporary marker
    setLocationFromCoords(lat, lon);
  } catch (error) {
    console.error(error);
    alert("There was a problem looking up that place. Please try again.");
  }
});

// Render the sidebar trip list with thumbnails
function renderTripList() {
  if (!tripListElement) return;

  tripListElement.innerHTML = "";

  if (trips.length === 0) {
    tripListElement.innerHTML =
      '<p style="font-size:0.8rem;color:#8a93b5;">No trips yet. Add one to see it here.</p>';
    return;
  }

  trips.forEach((trip) => {
    const card = document.createElement("div");
    card.className = "trip-card";
    card.dataset.tripId = trip.id;

    const thumbDiv = document.createElement("div");
    thumbDiv.className = "trip-thumb";

    // Pick best thumbnail source: uploaded image > imageUrl > placeholder
    let thumbSrc = "";
    if (trip.uploadedFileUrl && trip.uploadedFileType.startsWith("image/")) {
      thumbSrc = trip.uploadedFileUrl;
    } else if (trip.imageUrl) {
      thumbSrc = trip.imageUrl;
    }

    if (thumbSrc) {
      const img = document.createElement("img");
      img.src = thumbSrc;
      img.alt = trip.title || "Trip image";
      thumbDiv.appendChild(img);
    } else {
      thumbDiv.textContent = "No image";
    }

    const infoDiv = document.createElement("div");
    infoDiv.className = "trip-info";

    const titleSpan = document.createElement("div");
    titleSpan.className = "trip-title";
    titleSpan.textContent = trip.title || "Untitled trip";

    const locSpan = document.createElement("div");
    locSpan.className = "trip-location";
    const { lat, lng } = trip.marker.getLatLng();
    locSpan.textContent = `${lat.toFixed(2)}, ${lng.toFixed(2)}`;

    infoDiv.appendChild(titleSpan);
    infoDiv.appendChild(locSpan);

    card.appendChild(thumbDiv);
    card.appendChild(infoDiv);

    // When clicking a card, zoom to the marker and open popup + update main image
    card.addEventListener("click", () => {
      const { lat, lng } = trip.marker.getLatLng();
      map.setView([lat, lng], 8);
      trip.marker.openPopup();
      updateFeaturedImage(trip);
    });

    tripListElement.appendChild(card);
  });
}

// Build popup HTML for a trip object
function buildPopupHtml(trip) {
  let popupHtml = `<h3>${escapeHtml(trip.title)}</h3>`;
  popupHtml += `<p>${escapeHtml(trip.description)}</p>`;

  // Show online image if present
  if (trip.imageUrl) {
    const safeUrl = escapeAttribute(trip.imageUrl);
    popupHtml += `<div style="margin-top:0.5rem;">
      <div style="width:100%;margin:0.5rem 0;">
        <img src="${safeUrl}" alt="${escapeAttribute(trip.title)}"
             style="width:100%;height:auto;max-height:200px;display:block;border-radius:4px;object-fit:contain;" />
      </div>
    </div>`;
  }

  // Show online PDF link if present
  if (trip.pdfUrl) {
    const safePdfUrl = escapeAttribute(trip.pdfUrl);
    popupHtml += `<div style="margin-top:0.5rem;">
      <a href="${safePdfUrl}" target="_blank" rel="noopener noreferrer">
        View trip PDF (URL)
      </a>
    </div>`;
  }

  // Show uploaded file (image thumbnail or generic link)
  if (trip.uploadedFileUrl) {
    if (trip.uploadedFileType.startsWith("image/")) {
      popupHtml += `<div style="margin-top:0.5rem;">
        <div style="width:100%;margin:0.5rem 0;">
          <img src="${trip.uploadedFileUrl}" alt="Uploaded image"
               style="width:100%;height:auto;max-height:200px;display:block;border-radius:4px;object-fit:contain;" />
        </div>
      </div>`;
    } else if (trip.uploadedFileType === "application/pdf") {
      popupHtml += `<div style="margin-top:0.5rem;">
        <a href="${trip.uploadedFileUrl}" target="_blank" rel="noopener noreferrer">
          View uploaded PDF
        </a>
      </div>`;
    } else {
      popupHtml += `<div style="margin-top:0.5rem;">
        <a href="${trip.uploadedFileUrl}" target="_blank" rel="noopener noreferrer">
          Open uploaded file
        </a>
      </div>`;
    }
  }

  popupHtml += `<div style="margin-top:0.5rem;">
    <button class="edit-trip-button" data-trip-id="${trip.id}">
      Edit this trip
    </button>
  </div>`;

  return popupHtml;
}

// Update the large featured image panel
function updateFeaturedImage(trip) {
  if (!featuredImageFrame || !featuredImageTitle) return;

  featuredImageFrame.innerHTML = "";

  if (!trip) {
    const span = document.createElement("span");
    span.className = "featured-image-empty";
    span.textContent = "Select a trip or add one to see its image here.";
    featuredImageFrame.appendChild(span);
    return;
  }

  featuredImageTitle.textContent = trip.title || "Current trip image";

  // Choose the best image source: uploaded image > imageUrl
  let imgSrc = "";
  if (trip.uploadedFileUrl && trip.uploadedFileType.startsWith("image/")) {
    imgSrc = trip.uploadedFileUrl;
  } else if (trip.imageUrl) {
    imgSrc = trip.imageUrl;
  }

  if (imgSrc) {
    const img = document.createElement("img");
    img.src = imgSrc;
    img.alt = trip.title || "Trip image";
    featuredImageFrame.appendChild(img);
  } else {
    const span = document.createElement("span");
    span.className = "featured-image-empty";
    span.textContent = "This trip does not have an image.";
    featuredImageFrame.appendChild(span);
  }
}

// Handle clicking "Edit this trip" inside a popup
map.on("popupopen", (event) => {
  const popupElement = event.popup.getElement();
  if (!popupElement) return;

  const editButton = popupElement.querySelector(".edit-trip-button");
  if (!editButton) return;

  editButton.addEventListener("click", () => {
    const tripId = parseInt(editButton.getAttribute("data-trip-id"), 10);
    const trip = trips.find((t) => t.id === tripId);
    if (!trip) return;

    updateFeaturedImage(trip);

    currentEditingTripId = trip.id;

    // Fill the form with this trip's details
    titleInput.value = trip.title;
    descriptionInput.value = trip.description;
    imageUrlInput.value = trip.imageUrl || "";
    pdfUrlInput.value = trip.pdfUrl || "";

    // Note: we CANNOT auto-fill the file input for security reasons.
    // Existing uploaded file (if any) still works via trip.uploadedFileUrl.
    fileInput.value = "";
    if (currentUploadedFileUrl) {
      URL.revokeObjectURL(currentUploadedFileUrl);
      currentUploadedFileUrl = null;
      currentUploadedFileType = null;
    }

    // Use the marker's current location for editing
    const { lat, lng } = trip.marker.getLatLng();
    setLocationFromCoords(lat, lng);

    // Close the popup while editing
    map.closePopup();
  });
});

// When the form is submitted, create or update a marker + popup
form.addEventListener("submit", (event) => {
  event.preventDefault();

  const title = titleInput.value.trim();
  const description = descriptionInput.value.trim();
  const imageUrl = imageUrlInput.value.trim();
  const pdfUrl = pdfUrlInput.value.trim();
  const lat = parseFloat(latInput.value);
  const lng = parseFloat(lngInput.value);

  if (!title || !description || isNaN(lat) || isNaN(lng)) {
    alert(
      "Please pick a location (click on the map or search) and fill in the title and description."
    );
    return;
  }

  if (currentEditingTripId !== null) {
    // UPDATE existing trip
    const trip = trips.find((t) => t.id === currentEditingTripId);
    if (!trip) {
      // Fallback: if something went wrong, treat as new trip
      createNewTripFromForm(title, description, imageUrl, pdfUrl, lat, lng);
    } else {
      trip.title = title;
      trip.description = description;
      trip.imageUrl = imageUrl || "";
      trip.pdfUrl = pdfUrl || "";

      // If a new file was selected, update uploaded file info
      if (currentUploadedFileUrl) {
        trip.uploadedFileUrl = currentUploadedFileUrl;
        trip.uploadedFileType = currentUploadedFileType || "";
        // Do not revoke here; popup & list still need it
        currentUploadedFileUrl = null;
        currentUploadedFileType = null;
      }

      // Move marker to new location (if changed) and update popup
      trip.marker.setLatLng([lat, lng]);
      trip.marker.setPopupContent(buildPopupHtml(trip));
      trip.marker.openPopup();

      updateFeaturedImage(trip);
      renderTripList();
    }
  } else {
    // CREATE new trip
    createNewTripFromForm(title, description, imageUrl, pdfUrl, lat, lng);
  }

  // After saving, clear editing state
  currentEditingTripId = null;

  // Remove temporary click marker so it doesn't stay as a duplicate
  if (currentClickMarker) {
    map.removeLayer(currentClickMarker);
    currentClickMarker = null;
  }

  // Reset form
  form.reset();
  latInput.value = "";
  lngInput.value = "";
  updateSaveButtonState();

  // Clear file selection state for next entry
  fileInput.value = "";
  if (currentUploadedFileUrl) {
    URL.revokeObjectURL(currentUploadedFileUrl);
    currentUploadedFileUrl = null;
    currentUploadedFileType = null;
  }
});

// Create a brand new trip and marker using current form + file state
function createNewTripFromForm(title, description, imageUrl, pdfUrl, lat, lng) {
  const trip = {
    id: nextTripId++,
    title,
    description,
    imageUrl: imageUrl || "",
    pdfUrl: pdfUrl || "",
    uploadedFileUrl: currentUploadedFileUrl || "",
    uploadedFileType: currentUploadedFileType || "",
    marker: null,
  };

  const marker = L.marker([lat, lng]).addTo(map);
  trip.marker = marker;

  const popupHtml = buildPopupHtml(trip);

  // Bind popup with options so it doesn't auto-close other popups
  marker.bindPopup(popupHtml, {
    autoClose: false,
    closeOnClick: false,
  });

  markers.push(marker);
  trips.push(trip);

  marker.openPopup();
  updateFeaturedImage(trip);

  // Once stored in the trip, clear the form-level references
  currentUploadedFileUrl = null;
  currentUploadedFileType = null;

  renderTripList();
}

// Basic escaping helpers to avoid broken HTML from input
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttribute(str) {
  return str.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Initialize UI on load
updateSaveButtonState();
renderTripList();
updateFeaturedImage(null);
