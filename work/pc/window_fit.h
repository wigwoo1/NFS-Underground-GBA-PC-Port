#ifndef NFSUG_WINDOW_FIT_H
#define NFSUG_WINDOW_FIT_H

#include <math.h>

/* Fit a requested client rectangle, preserving its shape, inside a work area.
   Frame dimensions are the extra outer-window pixels reported by Win32. */
static int nfs_fit_client_size(int requested_width, int requested_height,
                               int frame_width, int frame_height,
                               int work_width, int work_height,
                               int *client_width, int *client_height) {
    if (requested_width < 1 || requested_height < 1 || frame_width < 0 ||
        frame_height < 0 || work_width < 1 || work_height < 1 ||
        !client_width || !client_height ||
        work_width <= frame_width || work_height <= frame_height)
        return 0;

    int available_width = work_width - frame_width;
    int available_height = work_height - frame_height;
    if (requested_width <= available_width &&
        requested_height <= available_height) {
        *client_width = requested_width;
        *client_height = requested_height;
        return 1;
    }

    double scale = fmin((double)available_width / requested_width,
                        (double)available_height / requested_height);
    if (!(scale > 0.0) || !isfinite(scale)) return 0;
    int width = (int)floor(requested_width * scale);
    int height = (int)floor(requested_height * scale);
    while (width > 0 && width + frame_width > work_width) --width;
    while (height > 0 && height + frame_height > work_height) --height;
    if (width < 1 || height < 1) return 0;
    *client_width = width;
    *client_height = height;
    return 1;
}

/* Rectangles use Win32 screen coordinates with exclusive right/bottom edges. */
static int nfs_rect_inside_work(int left, int top, int right, int bottom,
                                int work_left, int work_top,
                                int work_right, int work_bottom) {
    return right > left && bottom > top &&
           left >= work_left && top >= work_top &&
           right <= work_right && bottom <= work_bottom;
}

#endif
