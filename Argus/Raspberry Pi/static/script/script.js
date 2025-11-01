// --- Scroll-Aware Nav Bar ---
let lastScrollY = window.scrollY;
const mainNav = document.querySelector('.main-nav');


window.addEventListener('scroll', () => {
    if (window.scrollY > lastScrollY && window.scrollY > 100) {
        mainNav.classList.add('nav-hidden');
    } else {
        mainNav.classList.remove('nav-hidden');
    }
    lastScrollY = window.scrollY;
});

// --- Helper function for updating stat values with an animation ---
function updateStat(elementId, newValue, isStatus = false) {
    // FIX: Only update stats if the parent page is currently active (visible).
    const el = document.getElementById(elementId);
    if (!el) return;

    // Check if the stat element's container is active before updating
    let container = el.closest('.page');
    if (container && !container.classList.contains('active')) {
        return; // Skip update if not visible
    }

    const newValueStr = String(newValue);
    if (el.innerText !== newValueStr) {
        el.innerText = newValueStr;
        el.classList.add('data-flash');
        
        if (isStatus) {
            el.className = "status-display"; // Reset classes
            el.classList.add("status-" + newValueStr); // Add new status class
            el.classList.add("data-flash"); // Add animation
        }
        
        setTimeout(() => el.classList.remove('data-flash'), 400);
    }

    // --- BATTERY ICON LOGIC ---
    if (elementId === 'battery-value') {
        const fillEl = document.getElementById('battery-fill');
        if (fillEl) {
            const percentage = Math.max(0, Math.min(100, Number(newValue)));
            fillEl.style.width = percentage + '%';
            
            if (percentage <= 20) {
                fillEl.style.backgroundColor = 'var(--accent-red)';
            } else if (percentage <= 50) {
                fillEl.style.backgroundColor = 'var(--accent-orange)';
            } else {
                fillEl.style.backgroundColor = 'var(--accent-green)';
            }
        }
    }
}

// --- Helper function for showing the "Toast" notification ---
let toastTimeout;
function showToast(message) {
    const toast = document.getElementById('toast');
    const toastMessage = document.getElementById('toast-message');
    
    toastMessage.innerText = message;
    toast.classList.add('show');
    
    if (toastTimeout) clearTimeout(toastTimeout);
    
    toastTimeout = setTimeout(() => {
        toast.classList.remove('show');
    }, 2500);
}


// --- Global function for sending a mission command ---
function sendMissionCommand(command) {
    console.log(`Sending command: ${command}`);
    
    fetch('/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: command }),
    })
    .then(response => response.json())
    .then(data => {
        console.log('Server response:', data);
        if (data.status === 'success') {
            showToast(data.message);
        } else {
            showToast(data.message || "Unknown error");
        }
    })
    .catch(error => {
        console.error('Error sending command:', error);
        showToast(`TEST MODE: ${command}`);
        
        if (typeof mockActive !== 'undefined' && mockActive) {
            if (typeof currentCommand !== 'undefined') {
                    currentCommand = command;
            }
        }
    });
}


// --- Global function to start/stop the data-fetching loop ---
let mockData = { state: "INITIALIZING", distance: 99, battery_life: 100 };
let distTrend = -1;
let mockActive = false;
let stateTimer = 0;
let currentCommand = "PAUSED"; 
let dataIntervalId = null; 
let mockIntervalId = null; 

function updateMockData() {
    // Mock logic unchanged (omitted for brevity)
    if (currentCommand === "START_MISSION") {
        if (mockData.state === "PAUSED" || mockData.state === "INITIALIZING") { mockData.state = "SCOUTING"; }
    } else if (currentCommand === "PAUSE") {
        mockData.state = "PAUSED";
    } else if (currentCommand === "RETURN_HOME") {
        mockData.state = "RETURN_HOME";
    } else if (currentCommand === "SHUTDOWN") {
        mockData.state = "SHUTDOWN";
    }

    if (mockData.state === "SCOUTING" || mockData.state === "AVOIDING_OBSTACLE" || mockData.state === "RETURN_HOME") {
        mockData.battery_life -= 0.05; 
        if (mockData.battery_life <= 10) {
            mockData.battery_life = 10;
            mockData.state = "LOW_BATTERY";
        }

        if (mockData.state !== "LOW_BATTERY") {
            if (mockData.state === "SCOUTING") {
                mockData.distance += (distTrend * 2);
                if (mockData.distance <= 19) {
                    mockData.distance = 19;
                    mockData.state = "AVOIDING_OBSTACLE";
                    distTrend = 1;
                    stateTimer = 0;
                } else if (mockData.distance >= 150) {
                    mockData.distance = 150;
                    distTrend = -1;
                }
            } else if (mockData.state === "AVOIDING_OBSTACLE") {
                mockData.distance += (distTrend * 4);
                stateTimer++;
                if (stateTimer > 3) { mockData.state = "SCOUTING"; distTrend = -1; }
            }
        }
    }
    updateStat('rover-status', mockData.state, true);
    updateStat('distance-value', Math.round(mockData.distance));
    updateStat('battery-value', Math.round(mockData.battery_life));
}

function startMockDataLoop() {
    if(mockIntervalId) return; 
    console.warn("Real server not found or disconnected. Starting MOCK data mode.");
    mockActive = true;
    mockIntervalId = setInterval(updateMockData, 1000);
    updateMockData();
}

function stopDataLoops() {
    if (dataIntervalId) clearInterval(dataIntervalId);
    if (mockIntervalId) clearInterval(mockIntervalId);
    dataIntervalId = null;
    mockIntervalId = null;
    console.log("Data loops paused.");
}

function startDataLoop() {
    stopDataLoops(); // Clear existing loops first
    function fetchData() {
        fetch('/data') 
            .then(response => {
                if (!response.ok) throw new Error('Network response was not ok');
                return response.json();
            })
            .then(data => {
                updateStat('rover-status', data.state, true);
                updateStat('distance-value', data.distance);
                updateStat('battery-value', data.battery_life);
            })
            .catch(error => {
                console.error('Error fetching data:', error);
                updateStat('rover-status', 'DISCONNECTED', true);
                if(dataIntervalId) clearInterval(dataIntervalId);
                startMockDataLoop();
            });
    }

    fetch('/data') 
        .then(response => {
            if (response.ok) {
                console.log("Real server detected. Fetching real data.");
                dataIntervalId = setInterval(fetchData, 1000);
                fetchData();
            } else {
                throw new Error("Server responded, but not OK.");
            }
        })
        .catch(error => {
            startMockDataLoop();
        });
}

// --- LAUNCH SEQUENCE FUNCTION ---
function initiateLaunchSequence() {
    const button = document.getElementById('launch-dashboard-btn');
    const statusDiv = document.getElementById('launch-status');
    
    button.disabled = true;
    statusDiv.innerHTML = '<span class="launch-ring"></span> Initializing Systems...';
    statusDiv.style.color = 'var(--accent-orange)';

    // Simulate boot sequence for 1.5 seconds
    setTimeout(() => {
        statusDiv.innerHTML = 'LAUNCH SEQUENCE COMPLETE';
        statusDiv.style.color = 'var(--accent-green)';
        
        // Immediately transition to Dashboard
        setActivePage('page-dashboard');
        
        // Reset button after successful transition (in case user clicks Home again)
        setTimeout(() => {
            button.disabled = false;
            statusDiv.innerHTML = 'System Status: READY';
            statusDiv.style.color = 'var(--accent-green)';
        }, 500); 

    }, 1500); 
}

// --- NEW PARALLAX JS LOGIC ---
function applyHomeParallax() {
    const homeSection = document.getElementById('page-home');
    const saturn = document.getElementById('planet-saturn');
    const mars = document.getElementById('planet-mars');
    
    if (!homeSection) return; 

    function handleMouseMove(e) {
        // Check if we are on the Home page (or any page using parallax)
        const isHomeActive = homeSection.classList.contains('active');

        if (!isHomeActive) {
            // Stop further processing if not active
            return;
        }
        
        const rect = homeSection.getBoundingClientRect();
        
        // Normalize mouse position to [-1, 1] relative to center
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        
        const moveX = (e.clientX - centerX) / (rect.width / 2);
        const moveY = (e.clientY - centerY) / (rect.height / 2);
                                    
        // Planets (deep background layer)
        // Note: The zeroGravityFloat animation is additive to the parallax effect.
        if (saturn) {
            saturn.style.transform = `translate3d(${moveX * 8}px, ${moveY * 8}px, 0)`;
        }
        if (mars) {
            mars.style.transform = `translate3d(${-moveX * 5}px, ${-moveY * 5}px, 0)`;
        }
    }

    // Global listener on the window to track mouse movement anywhere
    window.addEventListener('mousemove', handleMouseMove);
    
    // Re-apply initial position on mouse exit (or page switch)
    window.addEventListener('mouseleave', () => {
            if (saturn) saturn.style.transform = 'translate3d(0, 0, 0)';
            if (mars) mars.style.transform = 'translate3d(0, 0, 0)';
    });
    
    // Re-apply initial position when parallax should stop
    document.querySelectorAll('.page').forEach(page => {
        page.addEventListener('transitionend', () => {
            // Only reset planets if the page is NOT home/active, letting the CSS animation run.
            if (page.id !== 'page-home' || !page.classList.contains('active')) {
                if (saturn) saturn.style.transform = ''; // Clear inline style to let CSS animation run
                if (mars) mars.style.transform = '';
            }
        });
    });
}
// --- END NEW PARALLAX JS LOGIC ---

// --- PAGE SWITCHING LOGIC (FIXED) ---
document.addEventListener('DOMContentLoaded', () => {
    const navLinks = document.querySelectorAll('.nav-link');
    const pages = document.querySelectorAll('.page');
    
    const defaultPageId = 'page-home'; 
    
    console.log("DOM loaded. Initializing page switcher.");
    
    // Run parallax initialization when the DOM is ready
    applyHomeParallax();

    // Function to set active page
    function setActivePage(pageId) {
        console.log(`Attempting to switch to: ${pageId}`);

        // 1. Deactivate all nav links and start deactivation of sections
        navLinks.forEach(nav => nav.classList.remove('active'));
        
        pages.forEach(page => page.classList.remove('active')); 

        // 2. Activate the new page and link
        const newPage = document.getElementById(pageId);
        const newLink = document.querySelector(`.nav-link[data-page="${pageId}"]`);
        
        if (newPage && newLink) {
            console.log(`Activating page: ${pageId}. Element exists.`);
            
            newPage.classList.add('active');
            newLink.classList.add('active');
            console.log(`Page ${pageId} successfully activated.`);
            
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
            console.error(`ERROR: Target page or link not found for ID: ${pageId}`);
        }

        // 3. Control Data Loops
        if (pageId === 'page-dashboard') {
            startDataLoop();
        } else {
            stopDataLoops();
        }
    }

    // Event listener for navigation buttons
    navLinks.forEach(link => {
        link.addEventListener('click', () => {
            const pageId = link.getAttribute('data-page');
            
            // FIX: Handle the 'Proceed to Dashboard' button click
            if (link.dataset.command === 'GOTO_DASHBOARD') {
                // If clicking a main nav link, just switch the page without the launch animation
                setActivePage('page-dashboard');
            } else {
                setActivePage(pageId);
            }
        });
    });

    // Set the default page on load
    setActivePage(defaultPageId);
});