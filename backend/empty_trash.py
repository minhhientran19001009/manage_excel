import os
import django

# Set up Django environment
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.local")
django.setup()

from apps.campaigns.google_services import get_google_services

def check_and_empty_trash():
    drive_service, _ = get_google_services()
    if not drive_service:
        print("Could not initialize Google Drive service.")
        return
        
    try:
        # Check quota
        about = drive_service.about().get(fields="storageQuota, user").execute()
        quota = about.get("storageQuota", {})
        limit = int(quota.get("limit", 0))
        usage = int(quota.get("usage", 0))
        user = about.get("user", {})
        
        print(f"User: {user.get('displayName')} ({user.get('emailAddress')})")
        print(f"Storage Limit: {limit / (1024**3):.2f} GB")
        print(f"Storage Usage: {usage / (1024**3):.2f} GB")
        if limit > 0:
            print(f"Usage Percentage: {(usage / limit) * 100:.2f}%")
            
        # Empty Trash
        print("Emptying Google Drive Trash to free up space...")
        drive_service.files().emptyTrash().execute()
        print("Trash emptied successfully!")
        
        # Check quota again
        about = drive_service.about().get(fields="storageQuota").execute()
        quota = about.get("storageQuota", {})
        usage_after = int(quota.get("usage", 0))
        print(f"New Storage Usage: {usage_after / (1024**3):.2f} GB")
        
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    check_and_empty_trash()
