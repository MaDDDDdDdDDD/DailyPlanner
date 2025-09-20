// This file contains sensitive API keys and should be kept out of version control.
// Add 'config.js' to your .gitignore file.

export const firebaseConfig = {
  apiKey: "AIzaSyAxEayQ6LHBnn0s8lL544R3ivkzSj4IuDs",
  authDomain: "dailyplannerapp-fb657.firebaseapp.com",
  projectId: "dailyplannerapp-fb657",
  storageBucket: "dailyplannerapp-fb657.appspot.com",
  messagingSenderId: "664172946138",
  appId: "1:664172946138:web:a6ad2cd4d9b8f15cdd7be3",
  measurementId: "G-FD50RXMP56"
};

// IMPORTANT: For client-side Firebase applications, the API key is generally safe to be public
// because it only identifies your project and controls access to client-side services.
// It does NOT grant access to your Firebase server-side configuration or user data without authentication.
// However, if you prefer to keep it hidden from your GitHub repository for privacy or organizational reasons,
// then adding this file to .gitignore is the correct approach.
// Ensure you have a mechanism to provide this key in your deployment environment if you're not just
// running locally. For a simple setup like this, anyone cloning the repo would need to create their
// own config.js with their Firebase project details or request yours.